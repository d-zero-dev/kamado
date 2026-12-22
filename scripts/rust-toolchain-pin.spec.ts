import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

import { ciToolchain } from './cargo-ci.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

const ACTION = '.github/actions/setup-rust/action.yml';

describe('the Rust version that CI uses', () => {
	test('is found exactly once by the Renovate manager of rust', () => {
		const { customManagers } = JSON.parse(read('.github/renovate.json')) as {
			customManagers: {
				depNameTemplate: string;
				managerFilePatterns: string[];
				matchStrings: string[];
			}[];
		};
		const manager = customManagers.find((m) => m.depNameTemplate === 'rust');
		const filePattern = new RegExp(manager!.managerFilePatterns[0]!.slice(1, -1));

		expect(filePattern.test(ACTION)).toBe(true);
		expect([
			...read(ACTION).matchAll(new RegExp(manager!.matchStrings[0]!, 'g')),
		]).toHaveLength(1);
	});

	test('is installed by the action only, never chosen by a workflow itself', () => {
		const directory = '.github/workflows';
		const choosing = readdirSync(path.join(root, directory)).filter((name) => {
			const source = read(`${directory}/${name}`);
			const runsCargo = /^\s*(?:run:\s*)?cargo\s|yarn lint/m.test(source);
			return (
				/\brustup\s|rust-toolchain@|\bcargo\s+\+/.test(source) ||
				(runsCargo && !source.includes('uses: ./.github/actions/setup-rust'))
			);
		});

		expect(choosing).toEqual([]);
	});

	test('is the toolchain that the Rust steps of `yarn lint` run with', () => {
		const { scripts } = JSON.parse(read('package.json')) as {
			scripts: Record<string, string>;
		};

		expect(ciToolchain()).toMatch(/^\d+\.\d+\.\d+$/);
		expect(read(ACTION)).toContain(`RUST_VERSION: '${ciToolchain()}'`);
		for (const name of ['lint:rustfmt', 'lint:rustfmt:check', 'lint:clippy']) {
			expect(scripts[name]).toMatch(/^node scripts\/cargo-ci\.mjs /);
		}
	});
});
