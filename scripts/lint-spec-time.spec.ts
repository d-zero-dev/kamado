import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { oxlintReports } from './lint-report.test-util.js';

let dir: string;

beforeAll(async () => {
	// Outside the repository: a file that stays here (the run was killed) would fail `yarn lint`.
	dir = await mkdtemp(path.join(tmpdir(), 'kamado-lint-spec-time-'));
});

afterAll(async () => {
	await rm(dir, { recursive: true, force: true });
});

/**
 * The lines of a spec that a rule reports, with the config of this repository.
 * @param rule - The rule, as oxlint names it in a report
 * @param source - The spec
 */
async function reportedLines(rule: string, source: string) {
	const file = path.join(dir, 'a.spec.ts');
	await writeFile(file, source);
	const reports = await oxlintReports(file);
	return reports.filter(([code]) => code === rule).map(([, line]) => line);
}

describe('a spec leaves a loaded machine the time it needs', () => {
	test('the waits of Vitest, which give up after 1 s, are reported', async () => {
		const lines = await reportedLines(
			'eslint(no-restricted-properties)',
			`import { expect, vi } from 'vitest';
export async function waits() {
	await vi.waitFor(() => {});
	await vi.waitUntil(() => true);
	await expect.poll(() => 1).toBe(1);
	return vi.fn();
}
`,
		);

		expect(lines).toStrictEqual([3, 4, 5]);
	});

	test('a limit that a test or a hook gives itself is reported', async () => {
		const lines = await reportedLines(
			'repo(no-test-timeout)',
			`import { afterEach, beforeAll, describe, onTestFinished, test } from 'vitest';
const LIMIT = 1000;
const run = () => {};
beforeAll(() => {}, 1000);
afterEach(run, LIMIT);
test('a', () => {}, 1000);
test.each([1, 2])('b %s', run, LIMIT);
test.skipIf(true)('c', { timeout: 1000 }, run);
describe('d', { timeout: LIMIT }, run);
test('e', () => {
	onTestFinished(run, 1000);
});
`,
		);

		expect(lines).toStrictEqual([4, 5, 6, 7, 8, 9, 11]);
	});

	test('a limit in options that are not written in the call is reported', async () => {
		const lines = await reportedLines(
			'repo(no-test-timeout)',
			`import { test, vi } from 'vitest';
const LIMITED = { timeout: 1000 } as const;
const run = () => {};
test('a', LIMITED, run);
test('b', { concurrent: true, ...LIMITED }, run);
test('c', { 'timeout': 1000 }, run);
vi.setConfig({ testTimeout: 1000 });
vi.setConfig({ 'hookTimeout': 1000 });
`,
		);

		expect(lines).toStrictEqual([4, 5, 6, 7, 8]);
	});

	test('a test or a hook without a limit is not reported', async () => {
		const lines = await reportedLines(
			'repo(no-test-timeout)',
			`import { beforeAll, describe, onTestFinished, test, vi } from 'vitest';
const run = () => {};
beforeAll(run);
test('a', () => {
	onTestFinished(run);
	setTimeout(run, 1000);
});
test.each([1, 2])('b %s', run);
test('c', { concurrent: true }, run);
const OPTIONS = { concurrent: true };
function declared() {}
test('e', OPTIONS, run);
test('f', OPTIONS, declared);
test('g', OPTIONS, () => {});
vi.setConfig({ maxConcurrency: 1 });
describe.skipIf(false)('d', run);
`,
		);

		expect(lines).toStrictEqual([]);
	});
});
