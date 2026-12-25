/**
 * The publish command of `release-automation publish` (`publishCommand` of
 * `.github/release-lines.json`, run with `DIST_TAG` set to the dist-tag it decided).
 *
 * Why not `lerna publish from-package`: `kamado` carries the addon of every platform, which
 * the publish workflow builds on their own platforms, packs into one tarball and loads from
 * that tarball on each platform. What is published is that same tarball, not a pack made
 * here. `@kamado-io/oxlint` (plain JavaScript) is packed in the same run and published with it.
 *
 * What it does: publishes each tarball whose version is not on the registry yet, in the order
 * of {@link PACKAGES}, with provenance (OIDC Trusted Publishing, no token). A version that is
 * on the registry is skipped, so that a run started again after a failure publishes only what
 * is missing. The registry is asked with `fetch`, and only a 200 and a 404 are answers: a
 * failure of the network, or a 5xx, is neither "it is there" nor "it is not".
 *
 * Environment: `DIST_TAG`, `KAMADO_TARBALL` and `KAMADO_OXLINT_TARBALL` (paths).
 *
 * Usage: DIST_TAG=<dist-tag> node scripts/publish-tarballs.mjs
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The packages in the order they are published. `@kamado-io/oxlint` goes first: `kamado` does
 * not depend on it, so when the second publish fails, what is out is the package that nothing
 * needs, and not a `kamado` that the README sends to an oxlint package of the same version
 * that is not there.
 */
export const PACKAGES = [
	{
		name: '@kamado-io/oxlint',
		manifest: 'packages/@kamado-io/oxlint/package.json',
		tarballEnv: 'KAMADO_OXLINT_TARBALL',
	},
	{
		name: 'kamado',
		manifest: 'packages/kamado/package.json',
		tarballEnv: 'KAMADO_TARBALL',
	},
];

/**
 * The URL of a version of a package in the registry.
 * @param {string} name - The package name
 * @param {string} version - The version
 * @returns {string}
 * @example
 * registryUrl('@kamado-io/oxlint', '3.0.0'); // 'https://registry.npmjs.org/@kamado-io%2Foxlint/3.0.0'
 */
export function registryUrl(name, version) {
	return `https://registry.npmjs.org/${name.replace('/', '%2F')}/${version}`;
}

/**
 * What to do with a version, from the status the registry answers.
 * @param {number} status - The HTTP status of the version
 * @returns {'skip' | 'publish'} `skip` when the version is on the registry, `publish` when it is not
 * @throws {Error} For any other status: it is neither "it is there" nor "it is not"
 * @example
 * registryAction(404); // 'publish'
 */
export function registryAction(status) {
	if (status === 200) {
		return 'skip';
	}
	if (status === 404) {
		return 'publish';
	}
	throw new Error(`the registry answered ${status}`);
}

/**
 * Publishes the tarballs whose version is not on the registry yet.
 * @param {object} options - The inputs
 * @param {string} options.root - The repository root
 * @param {Record<string, string | undefined>} options.env - The environment
 * @param {(url: string) => Promise<number>} options.status - Asks the registry for a status
 * @param {(tarball: string, tag: string) => void} options.publish - Publishes a tarball
 * @param {(message: string) => void} options.log - Reports what happens
 * @returns {Promise<{ name: string; version: string; action: 'skip' | 'publish' }[]>} What was done, in order
 * @throws {Error} When `DIST_TAG` or a tarball path is not set, or the registry gives no answer
 * @example
 * await publishTarballs({ root, env: process.env, status, publish, log: console.log });
 */
export async function publishTarballs({ root, env, status, publish, log }) {
	const tag = env.DIST_TAG;
	if (!tag) {
		throw new Error('DIST_TAG is not set');
	}
	const done = [];
	for (const pkg of PACKAGES) {
		const tarball = env[pkg.tarballEnv];
		if (!tarball) {
			throw new Error(`${pkg.tarballEnv} is not set`);
		}
		const { version } = JSON.parse(readFileSync(path.join(root, pkg.manifest), 'utf8'));
		const action = registryAction(await status(registryUrl(pkg.name, version)));
		if (action === 'skip') {
			log(`${pkg.name}@${version} is on npm already`);
		} else {
			log(`publishing ${pkg.name}@${version} with dist-tag ${tag}`);
			publish(tarball, tag);
		}
		done.push({ name: pkg.name, version, action });
	}
	return done;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await publishTarballs({
		root: path.resolve(import.meta.dirname, '..'),
		env: process.env,
		status: async (url) => {
			const response = await fetch(url);
			await response.body?.cancel();
			return response.status;
		},
		publish: (tarball, tag) => {
			const result = spawnSync(
				'npm',
				['publish', tarball, '--tag', tag, '--provenance'],
				{
					stdio: 'inherit',
				},
			);
			if (result.status !== 0) {
				throw new Error(`npm publish ${tarball} failed with ${result.status}`);
			}
		},
		log: console.log,
	});
}
