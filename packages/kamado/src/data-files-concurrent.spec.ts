/**
 * @file How `DataFiles` writes its cache files: the temporary files of one process. Apart
 * from `data-files.spec.ts` because the mock of `node:fs/promises` holds for the whole file.
 */
import type { DataPlan, RunOutcome } from './data-files.js';
import type * as FsPromises from 'node:fs/promises';

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { DataFiles } from './data-files.js';

/** The files `writeFile` was asked to write, in order. */
const written = vi.hoisted((): string[] => []);

vi.mock('node:fs/promises', async (importOriginal) => {
	const actual = await importOriginal<typeof FsPromises>();
	return {
		...actual,
		writeFile: (...args: Parameters<typeof actual.writeFile>) => {
			// The tests give paths.
			written.push(args[0] as string);
			return actual.writeFile(...args);
		},
	};
});

let dir = '';

beforeEach(() => {
	dir = mkdtempSync(path.join(tmpdir(), 'kamado-data-files-concurrent-'));
	mkdirSync(path.join(dir, 'data'));
	written.length = 0;
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/**
 * Two runs of the same data file in one process, writing its cache at once. They interleave on
 * one thread; writers on worker threads share the pid as well, so the names are the same case.
 * @param value - What the data file gives
 */
async function runTwiceAtOnce(value: unknown): Promise<void> {
	const plan: DataPlan = {
		cacheDir: path.join(dir, 'cache'),
		dataDir: path.join(dir, 'data'),
		extensions: ['.ts'],
		modules: [
			{
				key: 'a',
				source: path.join(dir, 'data', 'a.ts'),
				module: path.join(dir, 'a.mjs'),
				sources: [path.join(dir, 'data', 'a.ts')],
			},
		],
	};
	writeFileSync(plan.modules[0]!.source, 'export default 1;');
	const run = (): Promise<RunOutcome> =>
		Promise.resolve({ ok: true, value, reads: [], maxAge: null });
	const open = () =>
		new DataFiles(plan, {
			root: dir,
			replan: () => plan,
			run,
			now: () => 1_000_000,
			warn: () => {},
		});
	await Promise.all([open().runAll(), open().runAll()]);
}

test('a cache file that cannot be replaced leaves no temporary file', async () => {
	// A directory with an entry cannot be replaced by a file.
	mkdirSync(path.join(dir, 'cache', 'data', 'a.json'), { recursive: true });
	writeFileSync(path.join(dir, 'cache', 'data', 'a.json', 'keep'), '');

	await runTwiceAtOnce({ n: 1 });

	expect(written.filter((f) => f.endsWith('.tmp'))).toHaveLength(2);
	expect(readdirSync(path.join(dir, 'cache', 'data'))).toEqual(['a.json']);
});

test('two writes of one cache file at once in one process use temporary files of their own', async () => {
	await runTwiceAtOnce({ n: 1 });

	const cacheFile = path.join(dir, 'cache', 'data', 'a.json');
	const temporaries = written.filter((f) => f.startsWith(`${cacheFile}.`));
	expect(temporaries).toHaveLength(2);
	expect(new Set(temporaries).size).toBe(2);
	const shape = expect.stringMatching(
		new RegExp(String.raw`^a\.json\.${process.pid}\.[0-9a-f]{8}\.tmp$`),
	);
	expect(temporaries.map((f) => path.basename(f))).toEqual([shape, shape]);
	expect(JSON.parse(readFileSync(cacheFile, 'utf8'))).toMatchObject({
		version: 1,
		value: { n: 1 },
	});
	expect(readdirSync(path.join(dir, 'cache', 'data'))).toEqual(['a.json']);
});
