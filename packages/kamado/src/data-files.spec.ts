import type { DataModule, DataPlan, RunOutcome } from './data-files.js';

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { DataFiles, RETRY_AFTER_FAILURE_MS } from './data-files.js';
import { stampOf } from './data-stamp.js';
import { waitFor } from './wait-for.test-util.js';

let dir = '';
let clock = 1_000_000;
let outcomes: Record<string, RunOutcome[]> = {};
let runs: string[] = [];

/**
 * A run that answers what the test queued for the key, the last answer again and again.
 * @param file
 */
const run = (file: DataModule): Promise<RunOutcome> => {
	runs.push(file.key);
	const queue = outcomes[file.key] ?? [];
	const next = queue.length > 1 ? queue.shift() : queue[0];
	return Promise.resolve(next ?? { ok: false, message: 'nothing queued', reads: [] });
};

const done = (
	value: unknown,
	extra: { maxAge?: number | null; reads?: { path: string; stamp: string }[] } = {},
): RunOutcome => ({
	ok: true,
	value,
	reads: extra.reads ?? [],
	maxAge: extra.maxAge ?? null,
});

/**
 * @param keys - The keys of the data files; each is a file in the data directory
 */
function planOf(...keys: string[]): DataPlan {
	return {
		cacheDir: path.join(dir, 'cache'),
		dataDir: path.join(dir, 'data'),
		extensions: ['.ts'],
		modules: keys.map((key) => ({
			key,
			source: path.join(dir, 'data', `${key}.ts`),
			module: path.join(dir, `${key}.mjs`),
			sources: [path.join(dir, 'data', `${key}.ts`)],
		})),
	};
}

/**
 * @param plan - What the core says now
 * @param log - Collects the lines
 */
function open(plan: DataPlan, log: string[] = []): DataFiles {
	for (const module of plan.modules) {
		if (!existsSync(module.source)) {
			writeFileSync(module.source, 'export default 1;');
		}
	}
	return new DataFiles(plan, {
		root: dir,
		replan: () => plan,
		run,
		now: () => clock,
		verbose: (line) => log.push(line),
		warn: (line) => log.push(`WARN ${line}`),
	});
}

beforeEach(() => {
	dir = mkdtempSync(path.join(tmpdir(), 'kamado-data-files-'));
	mkdirSync(path.join(dir, 'data'));
	clock = 1_000_000;
	outcomes = {};
	runs = [];
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe('a build', () => {
	test('runs every file once, concurrently, and gives the values to the core', async () => {
		outcomes = { a: [done(1)], b: [done({ n: 2 })] };
		const files = open(planOf('a', 'b'));

		await files.runAll();

		expect(runs.toSorted()).toEqual(['a', 'b']);
		expect(files.executed()).toEqual({ a: { value: 1 }, b: { value: { n: 2 } } });
	});

	test('fails with every file that failed, named, and does not soften it with an old value', async () => {
		outcomes = {
			a: [{ ok: false, message: 'no answer', reads: [] }],
			b: [{ ok: false, message: 'refused', reads: [] }],
			c: [done(1)],
		};
		const files = open(planOf('a', 'b', 'c'));
		// A value on the disk from an earlier run.
		const earlier = open(planOf('a'));
		outcomes['a'] = [done('old')];
		await earlier.runAll();
		outcomes['a'] = [{ ok: false, message: 'no answer', reads: [] }];

		await expect(files.runAll()).rejects.toThrow(/a\.ts: no answer\n {2}b\.ts: refused/);
		// The value that an earlier run left on the disk does not soften a build.
		expect(files.executed()['a']).toEqual({ error: 'a.ts: no answer' });
	});

	test('says what it did without the value, only the first characters of its hash', async () => {
		const log: string[] = [];
		outcomes = { a: [done({ token: 'secret-value' })] };
		const files = open(planOf('a'), log);

		await files.runAll();

		expect(log).toHaveLength(1);
		expect(log[0]).toMatch(/^data a: ran \(\d+ms, hash [0-9a-f]{8}\)$/);
		expect(log.join(',')).not.toContain('secret');
	});
});

describe('the dev server', () => {
	test('starts from the disk when nothing the file is made of or read changed', async () => {
		const read = path.join(dir, 'rates.csv');
		writeFileSync(read, 'x');
		outcomes = {
			a: [done(1, { maxAge: 60, reads: [{ path: read, stamp: await stampOf(read) }] })],
		};
		await open(planOf('a')).runAll();
		runs = [];
		const log: string[] = [];

		const files = open(planOf('a'), log);
		await files.start();

		expect(runs).toEqual([]);
		expect(files.executed()).toEqual({ a: { value: 1 } });
		expect(log[0]).toMatch(/^data a: cache \(60s of maxAge left, hash [0-9a-f]{8}\)$/);
	});

	test('runs the file when what it read changed, or it is older than its maxAge', async () => {
		const read = path.join(dir, 'rates.csv');
		writeFileSync(read, 'x');
		outcomes = {
			a: [done(1, { maxAge: 60, reads: [{ path: read, stamp: await stampOf(read) }] })],
		};
		await open(planOf('a')).runAll();

		writeFileSync(read, 'xyz');
		runs = [];
		outcomes = { a: [done(2, { maxAge: 60 })] };
		const changed = open(planOf('a'));
		await changed.start();
		expect(runs).toEqual(['a']);

		clock += 61_000;
		runs = [];
		const aged = open(planOf('a'));
		outcomes = { a: [done(3)] };
		await aged.start();
		expect(runs).toEqual(['a']);
	});

	test('refresh runs again only what is out of date and says whether the core must be told', async () => {
		const read = path.join(dir, 'rates.csv');
		writeFileSync(read, 'x');
		outcomes = {
			a: [done(1, { reads: [{ path: read, stamp: await stampOf(read) }] }), done(2)],
			b: [done('b', { maxAge: 10 })],
		};
		const files = open(planOf('a', 'b'));
		await files.runAll();
		runs = [];

		expect(await files.refresh()).toBe(false);
		expect(runs).toEqual([]);

		writeFileSync(read, 'changed');
		expect(await files.refresh()).toBe(true);
		expect(runs).toEqual(['a']);
		expect(files.executed()['a']).toEqual({ value: 2 });

		// Older than the maxAge, and it makes the same value: nothing to tell the core.
		clock += 11_000;
		runs = [];
		expect(await files.refresh()).toBe(false);
		expect(runs).toEqual(['b']);
	});

	test('requests that come together wait for one run', async () => {
		outcomes = { a: [done(1, { maxAge: 1 })] };
		const files = open(planOf('a'));
		await files.runAll();
		clock += 2000;
		runs = [];

		await Promise.all([files.refresh(), files.refresh(), files.refresh()]);

		expect(runs).toEqual(['a']);
	});

	test('a file that fails keeps its last value and is not run for every request', async () => {
		const log: string[] = [];
		outcomes = { a: [done(1, { maxAge: 100 })] };
		const files = open(planOf('a'), log);
		await files.runAll();
		clock += 101_000;
		outcomes = { a: [{ ok: false, message: 'down', reads: [] }] };

		expect(await files.refresh()).toBe(false);

		expect(files.executed()).toEqual({ a: { value: 1 } });
		expect(log.at(-1)).toBe('WARN data a: failed (a.ts): down; the last value is used');
		runs = [];
		clock += RETRY_AFTER_FAILURE_MS + 1;
		await files.refresh();
		expect(runs, 'not before its maxAge has passed again').toEqual([]);
	});

	test('a file that failed and has no value fails its readers, and is tried again soon', async () => {
		outcomes = { a: [{ ok: false, message: 'down', reads: [] }, done(5)] };
		const files = open(planOf('a'));
		await files.start();

		expect(files.executed()).toEqual({ a: { error: 'a.ts: down' } });

		clock += 1000;
		runs = [];
		await files.refresh();
		expect(runs, 'too early').toEqual([]);

		clock += RETRY_AFTER_FAILURE_MS;
		expect(await files.refresh()).toBe(true);
		expect(files.executed()).toEqual({ a: { value: 5 } });
	});

	test('a file added to the data directory is run, and one removed is forgotten', async () => {
		outcomes = { a: [done(1)], b: [done(2)] };
		let plan = planOf('a');
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => plan,
			run,
			now: () => clock,
		});
		writeFileSync(plan.modules[0]!.source, 'x');
		await files.start();

		plan = planOf('a', 'b');
		for (const module of plan.modules) {
			writeFileSync(module.source, 'y');
		}
		expect(await files.refresh()).toBe(true);
		expect(Object.keys(files.executed())).toEqual(['a', 'b']);

		plan = planOf('b');
		rmSync(path.join(dir, 'data', 'a.ts'));
		expect(await files.refresh()).toBe(true);
		expect(Object.keys(files.executed())).toEqual(['b']);
	});

	test('a file it is made of that changes makes it run again', async () => {
		outcomes = { a: [done(1), done(2)] };
		const files = open(planOf('a'));
		await files.start();
		runs = [];

		const source = path.join(dir, 'data', 'a.ts');
		utimesSync(source, new Date(0), new Date(1000));
		await files.refresh();

		expect(runs).toEqual(['a']);
	});

	test('a cache file that is not what a run writes is not used, and does not stop the server', async () => {
		outcomes = { a: [done(1, { maxAge: 60 })] };
		const plan = planOf('a');
		await open(plan).runAll();
		writeFileSync(
			path.join(plan.cacheDir, 'data', 'a.json'),
			'{"version":1,"maxAge":null}',
		);
		runs = [];
		outcomes = { a: [done(2)] };

		const files = open(plan);
		await files.start();

		expect(runs).toEqual(['a']);
		expect(files.executed()).toEqual({ a: { value: 2 } });
	});

	test('a file that fails at the start with an old value on the disk is tried again after its maxAge', async () => {
		outcomes = { a: [done(1, { maxAge: 10 })] };
		await open(planOf('a')).runAll();
		clock += 11_000;
		outcomes = { a: [{ ok: false, message: 'down', reads: [] }, done(7)] };
		const files = open(planOf('a'));
		await files.start();
		expect(files.executed()).toEqual({ a: { value: 1 } });

		clock += 11_000;
		expect(await files.refresh()).toBe(true);

		expect(files.executed()).toEqual({ a: { value: 7 } });
	});

	test('a plan that cannot be made is said and tried again by the next request', async () => {
		const log: string[] = [];
		outcomes = { a: [done(1)] };
		let fails = true;
		const plan = planOf('a');
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => {
				if (fails) {
					throw new Error('data/b.ts:1:1: syntax error');
				}
				return planOf('a', 'b');
			},
			run,
			now: () => clock,
			warn: (line) => log.push(line),
		});
		writeFileSync(plan.modules[0]!.source, 'x');
		await files.start();
		outcomes['b'] = [done(2)];
		writeFileSync(path.join(dir, 'data', 'b.ts'), 'y');

		expect(await files.refresh()).toBe(false);
		expect(log).toEqual(['data files: data/b.ts:1:1: syntax error']);

		fails = false;
		expect(await files.refresh()).toBe(true);
		expect(Object.keys(files.executed())).toEqual(['a', 'b']);
	});

	test('a request that comes while a run is going looks again when it is over', async () => {
		const read = path.join(dir, 'rates.csv');
		writeFileSync(read, 'x');
		let release: () => void = () => {};
		let first = true;
		const plan = planOf('a');
		writeFileSync(plan.modules[0]!.source, 'x');
		const files = new DataFiles(plan, {
			root: dir,
			now: () => clock,
			run: (file) => {
				runs.push(file.key);
				if (first) {
					first = false;
					return Promise.resolve(done(1, { reads: [{ path: read, stamp: 'old' }] }));
				}
				return new Promise((resolve) => {
					release = () => resolve(done(2));
				});
			},
		});
		await files.start();
		runs = [];

		const early = files.refresh();
		// The first run is going once it was asked for: a release before that does nothing, and
		// `early` would never settle.
		await waitFor(() => expect(runs).toEqual(['a']));
		const late = files.refresh();
		release();
		await early;
		await late;

		expect(files.executed()).toEqual({ a: { value: 2 } });
	});

	test('a request that comes while a run is going runs again what changed after that run began', async () => {
		const read = path.join(dir, 'rates.csv');
		writeFileSync(read, 'x');
		let release: () => void = () => {};
		let started: () => void = () => {};
		const second = new Promise<void>((resolve) => {
			started = resolve;
		});
		let calls = 0;
		const plan = planOf('a');
		writeFileSync(plan.modules[0]!.source, 'x');
		const files = new DataFiles(plan, {
			root: dir,
			now: () => clock,
			run: async (file) => {
				runs.push(file.key);
				calls += 1;
				const call = calls;
				// What the file was when the run read it, as the process of a data file reports it.
				const reads = [{ path: read, stamp: await stampOf(read) }];
				if (call === 2) {
					await new Promise<void>((resolve) => {
						release = resolve;
						started();
					});
				}
				return done(call, { reads });
			},
		});
		await files.start();
		runs = [];

		writeFileSync(read, 'xx');
		const early = files.refresh();
		await second;
		writeFileSync(read, 'xxx');
		const late = files.refresh();
		release();
		await early;
		expect(await late).toBe(true);

		expect(runs).toEqual(['a', 'a']);
		expect(files.executed()).toEqual({ a: { value: 3 } });
	});

	test.each([
		['the data file itself', path.join('data', 'a.ts')],
		['a module it imports', 'lib.ts'],
	])(
		'a save made while a file runs is seen by the next request: %s',
		async (_, saved) => {
			const source = path.join(dir, 'data', 'a.ts');
			const imported = path.join(dir, 'lib.ts');
			writeFileSync(source, 'x');
			writeFileSync(imported, 'x');
			const [made] = planOf('a').modules;
			const plan = {
				...planOf('a'),
				modules: [{ ...made!, sources: [source, imported] }],
			};
			let calls = 0;
			const files = new DataFiles(plan, {
				root: dir,
				replan: () => plan,
				now: () => clock,
				run: (file) => {
					runs.push(file.key);
					calls += 1;
					// Saved while the second run is going, which the first save asked for.
					if (calls === 2) {
						writeFileSync(path.join(dir, saved), 'saved while it ran');
					}
					return Promise.resolve(done(calls));
				},
			});
			await files.start();
			writeFileSync(source, 'xx');
			await files.refresh();
			runs = [];

			expect(await files.refresh()).toBe(true);

			expect(runs).toEqual(['a']);
			expect(files.executed()).toEqual({ a: { value: 3 } });
		},
	);

	test('a save made while the plan is made again is seen by the next request', async () => {
		const source = path.join(dir, 'data', 'a.ts');
		const imported = path.join(dir, 'lib.ts');
		writeFileSync(source, 'x');
		writeFileSync(imported, 'x');
		const [made] = planOf('a').modules;
		const plan = { ...planOf('a'), modules: [{ ...made!, sources: [source, imported] }] };
		let calls = 0;
		let savesWhileCompiled = false;
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => {
				// The core compiles the data files here: what it read is from before the save.
				if (savesWhileCompiled) {
					savesWhileCompiled = false;
					writeFileSync(imported, 'saved while it was compiled');
				}
				return plan;
			},
			now: () => clock,
			run: (file) => {
				runs.push(file.key);
				calls += 1;
				return Promise.resolve(done(calls));
			},
		});
		await files.start();
		writeFileSync(source, 'xx');
		savesWhileCompiled = true;
		await files.refresh();
		runs = [];

		expect(await files.refresh()).toBe(true);

		expect(runs).toEqual(['a']);
		expect(files.executed()).toEqual({ a: { value: 3 } });
	});

	test.each([
		['the same directory', 'data', 'data'],
		['a directory that the config names now', 'data', 'data2'],
	])(
		'a data file added while the plan is made again is seen by the next request: %s',
		async (_, from, to) => {
			mkdirSync(path.join(dir, to), { recursive: true });
			const at = (name: string, ...keys: string[]): DataPlan => ({
				...planOf(...keys),
				dataDir: path.join(dir, name),
				modules: planOf(...keys).modules.map((module) => {
					const source = path.join(dir, name, `${module.key}.ts`);
					return { ...module, source, sources: [source] };
				}),
			});
			writeFileSync(path.join(dir, from, 'a.ts'), 'x');
			writeFileSync(path.join(dir, to, 'a.ts'), 'x');
			const added = path.join(dir, to, 'b.ts');
			outcomes['a'] = [done(1)];
			outcomes['b'] = [done(2)];
			const files = new DataFiles(at(from, 'a'), {
				root: dir,
				replan: () => {
					// The core reads the directory first: a file that comes after that is not in the plan.
					const plan = existsSync(added) ? at(to, 'a', 'b') : at(to, 'a');
					writeFileSync(added, 'x');
					return plan;
				},
				now: () => clock,
				run,
			});
			await files.start();
			await files.reload();
			expect(Object.keys(files.executed())).toEqual(['a']);

			expect(await files.refresh()).toBe(true);

			expect(files.executed()).toEqual({ a: { value: 1 }, b: { value: 2 } });
		},
	);

	test('a file that writes to what it is made of runs for every request: a save would look the same', async () => {
		const imported = path.join(dir, 'lib.ts');
		writeFileSync(imported, '');
		const [made] = planOf('a').modules;
		const plan = {
			...planOf('a'),
			modules: [{ ...made!, sources: [made!.source, imported] }],
		};
		writeFileSync(made!.source, 'x');
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => plan,
			now: () => clock,
			run: (file) => {
				runs.push(file.key);
				// Longer each time: a file system can give two writes in a row the same time.
				writeFileSync(imported, 'x'.repeat(runs.length));
				return Promise.resolve(done(1));
			},
		});

		await files.start();
		await files.refresh();
		await files.refresh();

		expect(runs).toEqual(['a', 'a', 'a']);
	});

	test('a file that writes to what it read with `readFile` runs for every request too', async () => {
		const read = path.join(dir, 'rates.csv');
		writeFileSync(read, '');
		const plan = planOf('a');
		writeFileSync(plan.modules[0]!.source, 'x');
		const files = new DataFiles(plan, {
			root: dir,
			now: () => clock,
			run: async (file) => {
				runs.push(file.key);
				const reads = [{ path: read, stamp: await stampOf(read) }];
				writeFileSync(read, 'x'.repeat(runs.length));
				return done(1, { reads });
			},
		});

		await files.start();
		await files.refresh();
		await files.refresh();

		expect(runs).toEqual(['a', 'a', 'a']);
	});

	test('the requests that come while a file runs share the one run after it, also when each run asks for another', async () => {
		const imported = path.join(dir, 'lib.ts');
		writeFileSync(imported, '');
		const [made] = planOf('a').modules;
		const plan = {
			...planOf('a'),
			modules: [{ ...made!, sources: [made!.source, imported] }],
		};
		writeFileSync(made!.source, 'x');
		const releases: (() => void)[] = [];
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => plan,
			now: () => clock,
			run: async (file) => {
				runs.push(file.key);
				writeFileSync(imported, 'x'.repeat(runs.length));
				const nth = runs.length;
				// The two runs the requests below come in. Any more goes on by itself, so that one too
				// many is counted and is not waited for.
				if (nth === 2 || nth === 3) {
					await new Promise<void>((resolve) => {
						releases.push(resolve);
					});
				}
				return done(nth);
			},
		});
		await files.start();

		const first = files.refresh();
		await waitFor(() => expect(releases).toHaveLength(1));
		const second = Array.from({ length: 10 }, () => files.refresh());
		releases[0]!();
		await first;
		await waitFor(() => expect(releases).toHaveLength(2));
		// These come while the second run is going, and have to see what is saved during it.
		const third = Array.from({ length: 10 }, () => files.refresh());
		releases[1]!();
		expect(await Promise.all(second)).toEqual(second.map(() => true));
		await Promise.all(third);

		expect(runs).toHaveLength(4);
		expect(files.executed()).toEqual({ a: { value: 4 } });
	});

	test('a save made while a file runs and fails is seen by the next request', async () => {
		const plan = planOf('a');
		const { source } = plan.modules[0]!;
		writeFileSync(source, 'x');
		let calls = 0;
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => plan,
			now: () => clock,
			run: () => {
				calls += 1;
				if (calls > 1) {
					return Promise.resolve(done('repaired'));
				}
				writeFileSync(source, 'repaired while it ran');
				return Promise.resolve({ ok: false, message: 'broken', reads: [] });
			},
		});
		await files.start();

		expect(await files.refresh()).toBe(true);
		expect(files.executed()).toEqual({ a: { value: 'repaired' } });
	});

	test.each([
		['while the file runs', 0],
		// One more file than can run at once, so that the last one waits.
		['while the file waits for its turn', availableParallelism()],
	])(
		'a save made during a build is seen by the server that starts after it: %s',
		async (_, before) => {
			const plan = planOf(...Array.from({ length: before + 1 }, (__, i) => `k${i}`));
			for (const module of plan.modules) {
				writeFileSync(module.source, 'x');
			}
			const last = plan.modules.at(-1)!;
			const files = () =>
				new DataFiles(plan, {
					root: dir,
					replan: () => plan,
					now: () => clock,
					run: (file) => {
						// The first file to run saves the last one, which was compiled before.
						if (runs.length === 0) {
							writeFileSync(last.source, 'saved during the build');
						}
						runs.push(file.key);
						return Promise.resolve(done(1));
					},
				});
			await files().runAll();
			runs = ['the build is over'];

			await files().start();

			expect(runs).toEqual(['the build is over', last.key]);
		},
	);

	test('a save made while a file waits for its turn to run is seen by the next request', async () => {
		// One more file than can run at once, so that the last one waits.
		const plan = planOf(
			...Array.from({ length: availableParallelism() + 1 }, (_, i) => `k${i}`),
		);
		for (const module of plan.modules) {
			writeFileSync(module.source, 'x');
		}
		const last = plan.modules.at(-1)!;
		let saved = false;
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => plan,
			now: () => clock,
			run: (file) => {
				runs.push(file.key);
				// Saved while the first file runs: the plan made of the last one is from before.
				if (!saved) {
					saved = true;
					writeFileSync(last.source, 'saved while it waited');
				}
				return Promise.resolve(done(1));
			},
		});
		await files.start();
		runs = [];

		await files.refresh();

		expect(runs).toEqual([last.key]);
	});

	test('a failure that is followed by the same value tells the core nothing', async () => {
		outcomes = {
			a: [done(1, { maxAge: 10 }), { ok: false, message: 'down', reads: [] }, done(1)],
		};
		const files = open(planOf('a'));
		await files.runAll();
		clock += 11_000;
		expect(await files.refresh()).toBe(false);
		clock += 11_000;

		expect(await files.refresh()).toBe(false);
	});

	test('a data file of the extensions the core names is looked for, and a type declaration is not', async () => {
		const plan = { ...planOf('a'), extensions: ['.ts', '.mjs'] };
		const files = open(plan);
		outcomes = { a: [done(1)] };
		await files.start();
		runs = [];

		writeFileSync(path.join(dir, 'data', 'types.d.ts'), 'export {};');
		expect(await files.refresh(), 'a declaration is not a data file').toBe(false);
		expect(runs).toEqual([]);
	});

	test('reload plans again and runs a file that the new plan has', async () => {
		outcomes = { a: [done(1)], b: [done(2)] };
		let plan = planOf('a');
		const files = new DataFiles(plan, {
			root: dir,
			replan: () => plan,
			run,
			now: () => clock,
		});
		writeFileSync(plan.modules[0]!.source, 'x');
		await files.start();

		plan = planOf('a', 'b');
		writeFileSync(plan.modules[1]!.source, 'y');
		await files.reload();

		expect(Object.keys(files.executed())).toEqual(['a', 'b']);
	});
});
