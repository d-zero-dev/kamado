import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

import {
	PACKAGES,
	publishTarballs,
	registryAction,
	registryUrl,
} from './publish-tarballs.mjs';

const root = path.resolve(import.meta.dirname, '..');

/**
 * @param manifest - A path of a package.json from the repository root
 * @returns The version the package.json states
 */
function versionOf(manifest: string): string {
	return JSON.parse(readFileSync(path.join(root, manifest), 'utf8')).version;
}

const env = {
	DIST_TAG: 'alpha',
	KAMADO_OXLINT_TARBALL: '/tmp/oxlint.tgz',
	KAMADO_TARBALL: '/tmp/kamado.tgz',
};

/**
 * @param statuses - The status the registry answers for each package name
 * @returns The inputs of `publishTarballs`, and what they recorded
 */
function fakes(statuses: Record<string, number>) {
	const asked: string[] = [];
	const published: { tarball: string; tag: string }[] = [];
	return {
		asked,
		published,
		options: {
			root,
			env,
			status: (url: string) => {
				asked.push(url);
				const name = PACKAGES.find((pkg) =>
					url.includes(pkg.name.replace('/', '%2F')),
				)?.name;
				return Promise.resolve(statuses[name ?? ''] ?? 500);
			},
			publish: (tarball: string, tag: string) => {
				published.push({ tarball, tag });
			},
			log: () => {},
		},
	};
}

describe('registryUrl', () => {
	test('encodes the slash of a scoped package', () => {
		expect(registryUrl('@kamado-io/oxlint', '3.0.0')).toBe(
			'https://registry.npmjs.org/@kamado-io%2Foxlint/3.0.0',
		);
	});

	test('leaves an unscoped package as it is', () => {
		expect(registryUrl('kamado', '3.0.0-alpha.8')).toBe(
			'https://registry.npmjs.org/kamado/3.0.0-alpha.8',
		);
	});
});

describe('registryAction', () => {
	test('a version on the registry is skipped', () => {
		expect(registryAction(200)).toBe('skip');
	});

	test('a version that is not on the registry is published', () => {
		expect(registryAction(404)).toBe('publish');
	});

	test.each([403, 429, 500, 502, 503])(
		'%i is neither "it is there" nor "it is not"',
		(status) => {
			expect(() => registryAction(status)).toThrow(`the registry answered ${status}`);
		},
	);
});

describe('PACKAGES', () => {
	test('@kamado-io/oxlint is published before kamado', () => {
		expect(PACKAGES.map(({ name }) => name)).toEqual(['@kamado-io/oxlint', 'kamado']);
	});
});

describe('publishTarballs', () => {
	test('publishes both tarballs with the dist-tag, @kamado-io/oxlint first', async () => {
		const { options, published } = fakes({ '@kamado-io/oxlint': 404, kamado: 404 });
		const done = await publishTarballs(options);

		expect(published).toEqual([
			{ tarball: '/tmp/oxlint.tgz', tag: 'alpha' },
			{ tarball: '/tmp/kamado.tgz', tag: 'alpha' },
		]);
		expect(done).toEqual([
			{
				name: '@kamado-io/oxlint',
				version: versionOf('packages/@kamado-io/oxlint/package.json'),
				action: 'publish',
			},
			{
				name: 'kamado',
				version: versionOf('packages/kamado/package.json'),
				action: 'publish',
			},
		]);
	});

	test('asks the registry for the version in each package.json', async () => {
		const { options, asked } = fakes({ '@kamado-io/oxlint': 404, kamado: 404 });
		await publishTarballs(options);

		expect(asked).toEqual([
			registryUrl(
				'@kamado-io/oxlint',
				versionOf('packages/@kamado-io/oxlint/package.json'),
			),
			registryUrl('kamado', versionOf('packages/kamado/package.json')),
		]);
	});

	test('a run started again publishes only what is missing', async () => {
		const { options, published } = fakes({ '@kamado-io/oxlint': 200, kamado: 404 });
		const done = await publishTarballs(options);

		expect(published).toEqual([{ tarball: '/tmp/kamado.tgz', tag: 'alpha' }]);
		expect(done.map(({ action }) => action)).toEqual(['skip', 'publish']);
	});

	test('publishes nothing when both are on the registry', async () => {
		const { options, published } = fakes({ '@kamado-io/oxlint': 200, kamado: 200 });
		await publishTarballs(options);

		expect(published).toEqual([]);
	});

	test('stops at a registry answer that is neither 200 nor 404, keeping what is out', async () => {
		const { options, published } = fakes({ '@kamado-io/oxlint': 404, kamado: 503 });

		await expect(publishTarballs(options)).rejects.toThrow('the registry answered 503');
		expect(published).toEqual([{ tarball: '/tmp/oxlint.tgz', tag: 'alpha' }]);
	});

	test('does not publish anything without DIST_TAG', async () => {
		const { options, published } = fakes({ '@kamado-io/oxlint': 404, kamado: 404 });

		await expect(
			publishTarballs({ ...options, env: { ...env, DIST_TAG: undefined } }),
		).rejects.toThrow('DIST_TAG is not set');
		expect(published).toEqual([]);
	});

	test.each(['KAMADO_TARBALL', 'KAMADO_OXLINT_TARBALL'])(
		'does not publish a package whose tarball %s is not set',
		async (name) => {
			const { options } = fakes({ '@kamado-io/oxlint': 404, kamado: 404 });

			await expect(
				publishTarballs({ ...options, env: { ...env, [name]: undefined } }),
			).rejects.toThrow(`${name} is not set`);
		},
	);
});
