import type * as ChildProcess from 'node:child_process';

import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { devNull, tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { createHeadDiff } from './head-diff.js';
import { readObjectFormat } from './head.js';

vi.mock('node:child_process', { spy: true });

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(path.join(tmpdir(), 'kamado-head-diff-format-'));
	vi.stubEnv('GIT_CONFIG_GLOBAL', devNull);
	vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
	git('init', '-q', '-b', 'main', '--object-format=sha256');
	await mkdir(path.join(dir, 'src'));
	await writeFile(path.join(dir, 'src/a.html'), 'a');
	git('add', '.');
	git('commit', '-q', '-m', 'first');
});

afterEach(async () => {
	vi.unstubAllEnvs();
	vi.mocked(spawn).mockReset();
	await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/**
 * Runs `git` in the test directory.
 * @param args - The arguments
 */
function git(...args: string[]): string {
	return execFileSync(
		'git',
		[
			'-c',
			'user.name=Test',
			'-c',
			'user.email=test@example.com',
			'-c',
			'maintenance.auto=false',
			'-c',
			'gc.auto=0',
			...args,
		],
		{ cwd: dir, encoding: 'utf8' },
	).trim();
}

/**
 * Makes the question for the object format fail, as it does when `git` takes too long. Every
 * other call of `git` is the real one.
 * @param times - How many of the questions fail, from the next one on
 */
async function failFormat(times: number): Promise<void> {
	const actual = await vi.importActual<typeof ChildProcess>('node:child_process');
	let left = times;
	vi.mocked(spawn).mockImplementation(((
		file: string,
		args: string[],
		options: ChildProcess.SpawnOptions,
	) => {
		if (args.includes('--show-object-format') && left > 0) {
			left -= 1;
			return actual.spawn(process.execPath, ['-e', 'process.exit(1)'], options);
		}
		return actual.spawn(file, args, options);
	}) as never);
}

/**
 * A core for which nothing differs, and that writes down the formats it is told.
 * @param formats - Where the formats are written
 */
function fakeCore(formats: unknown[]) {
	return {
		uiDiffFiles(_handle: string, query: string) {
			formats.push((JSON.parse(query) as { format: unknown }).format);
			return JSON.stringify({ files: [], overrides: null });
		},
		uiDiff: () => JSON.stringify({ version: 1, pages: {}, columns: [] }),
		uiEdit: () => JSON.stringify({ ok: true }),
	};
}

test('the object format is not known when git does not answer', async () => {
	await failFormat(1);
	expect(await readObjectFormat(dir)).toBeNull();
	expect(await readObjectFormat(dir)).toBe('sha256');
});

test('the object format is not known when git takes longer than its limit', async () => {
	const actual = await vi.importActual<typeof ChildProcess>('node:child_process');
	const children: ChildProcess.ChildProcess[] = [];
	vi.mocked(spawn).mockImplementation(((
		_file: string,
		_args: string[],
		options: ChildProcess.SpawnOptions,
	) => {
		const child = actual.spawn(
			process.execPath,
			['-e', 'setInterval(() => {}, 1000)'],
			options,
		);
		children.push(child);
		return child;
	}) as never);
	vi.stubEnv('KAMADO_GIT_TIMEOUT_MS', '50');
	expect(await readObjectFormat(dir)).toBeNull();
	expect(children.map((child) => child.killed)).toEqual([true]);
});

test('a difference that was asked for while git did not answer is nothing, and the next one is compared by the right format', async () => {
	await failFormat(1);
	const formats: unknown[] = [];
	const head = createHeadDiff({ cwd: dir, core: fakeCore(formats), handle: 'h1' });
	expect(await head.diff(['/a.html'])).toBeNull();
	expect(formats).toEqual([]);
	expect(await head.diff(['/a.html'])).toMatchObject({ version: 1 });
	expect(await head.diff(['/a.html'])).toMatchObject({ version: 1 });
	expect(formats).toEqual(['sha256', 'sha256']);
	// Once in vain and once for the answer, which is kept.
	const asked = vi
		.mocked(spawn)
		.mock.calls.filter(([, args]) => args.includes('--show-object-format'));
	expect(asked).toHaveLength(2);
});

test('a revert that was asked for while git did not answer writes nothing', async () => {
	await failFormat(1);
	const formats: unknown[] = [];
	const head = createHeadDiff({ cwd: dir, core: fakeCore(formats), handle: 'h1' });
	const request = {
		url: '/a.html',
		expect: {},
		key: 'title',
		head: git('rev-parse', 'HEAD'),
	};
	expect(await head.revert(request)).toEqual({ kind: 'noHead' });
	expect(formats).toEqual([]);
	expect(await head.revert(request)).toEqual({ kind: 'edit', result: { ok: true } });
	expect(formats).toEqual(['sha256']);
});
