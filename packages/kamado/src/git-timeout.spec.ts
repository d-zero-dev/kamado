import { execFile } from 'node:child_process';

import { afterEach, describe, expect, test, vi } from 'vitest';

import { gitTimeout } from './git-timeout.js';
import { findUnsaved } from './sync/unsaved.js';
import { readGit } from './ui/git.js';
import { readHeadOid, readHeadTexts } from './ui/head.js';

vi.mock('node:child_process', { spy: true });

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	vi.mocked(execFile).mockReset();
});

describe('gitTimeout', () => {
	test.each([
		['the limit it is given', undefined, 2000],
		['that of `KAMADO_GIT_TIMEOUT_MS`', '600000', 600_000],
		['the limit it is given, when the variable is empty', '', 2000],
		['the limit it is given, when the variable is no number', 'long', 2000],
		['the limit it is given, when the variable is 0', '0', 2000],
		['the limit it is given, when a number is only the start of it', '10s', 2000],
		['the limit it is given, when the number has separators', '600_000', 2000],
		['the limit it is given, when the variable is below 0', '-1', 2000],
		['that of the variable in any way JavaScript writes it', '6e5', 600_000],
		[
			'the longest a timer can be, when the variable is more',
			'99999999999',
			2_147_483_647,
		],
	])('is %s', (_, value, expected) => {
		vi.stubEnv('KAMADO_GIT_TIMEOUT_MS', value);
		expect(gitTimeout(2000)).toBe(expected);
	});
});

describe('the limit of every call of `git`', () => {
	test.each([
		{
			title: 'is its own',
			value: undefined,
			header: [2000, 2000],
			sync: [10_000, 10_000, 30_000],
			commit: [10_000, 60_000],
		},
		{
			title: 'is that of `KAMADO_GIT_TIMEOUT_MS` when there is one',
			value: '600000',
			header: [600_000, 600_000],
			sync: [600_000, 600_000, 600_000],
			commit: [600_000, 600_000],
		},
	])('$title', async ({ value, header, sync, commit }) => {
		vi.stubEnv('KAMADO_GIT_TIMEOUT_MS', value);
		const limits: unknown[] = [];
		// `git` is not started: it answers at once, with nothing.
		vi.mocked(execFile).mockImplementation(((...call: unknown[]) => {
			limits.push((call[2] as { readonly timeout: unknown }).timeout);
			(call[3] as (error: null, stdout: string, stderr: string) => void)(null, '', '');
		}) as never);

		await readGit(import.meta.dirname);
		expect(limits.splice(0)).toEqual(header);

		await findUnsaved({
			cwd: import.meta.dirname,
			inputDir: import.meta.dirname,
			files: [import.meta.filename],
		});
		expect(limits.splice(0)).toEqual(sync);

		// These set a timer of their own, whatever `git` answers.
		const timers = vi.spyOn(globalThis, 'setTimeout');
		await readHeadOid(import.meta.dirname);
		await readHeadTexts(import.meta.dirname, ['0'.repeat(40)]);
		expect(timers.mock.calls.map(([, ms]) => ms)).toEqual(commit);
	});
});
