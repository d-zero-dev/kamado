/**
 * What a script starts is stopped with it: `runner.ts` makes the process of the script the leader
 * of a process group and stops the group, and `child.ts` stops its own group when kamado is gone.
 * Each case has the script start a process that starts one of its own, ends the run in one way,
 * and looks whether they are still there. A case in which kamado itself goes runs `runScript` in a
 * process of its own, because the test cannot kill itself.
 */
import { fork, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { waitFor } from '../wait-for.test-util.js';
import { runScript, type Run } from './runner.js';

const RUNNER = fileURLToPath(new URL('runner.ts', import.meta.url));
const CHILD = fileURLToPath(new URL('child.ts', import.meta.url));

/** A process that runs a script as kamado does, so that the test can end it. */
const HOST = `import { writeFileSync } from 'node:fs';
const [runner, script, returned] = process.argv.slice(2);
const { runScript } = await import(runner);
const run = runScript({ script, pages: [], inputDir: '/site/src', onLog: () => {} });
`;

/** What a host does once it has started the script: it is appended to {@link HOST}. */
const STAYS = 'setInterval(() => {}, 1000);';
const WAITS_FOR_THE_RESULT = `${STAYS}
await run.done;
writeFileSync(returned, '');`;
const ASKS_TO_WRITE = `${WAITS_FOR_THE_RESULT}
await run.write(null, null);`;

let dir: string;
/** The files the pids of each case are written to, so that a failed case leaves nothing behind. */
const marks: string[] = [];
const hosts: ChildProcess[] = [];

beforeAll(() => {
	dir = mkdtempSync(path.join(tmpdir(), 'kamado-sync-group-'));
});
afterAll(() => {
	for (const host of hosts) {
		host.kill('SIGKILL');
	}
	const left = marks.flatMap((mark) => [...pidsIn(`${mark}.script`), ...pidsIn(mark)]);
	for (const pid of aliveOf(left)) {
		process.kill(pid, 'SIGKILL');
	}
	rmSync(dir, { recursive: true, force: true });
});

/**
 * The pids written to a file; none when it is not there.
 * @param file - The file
 */
function pidsIn(file: string): number[] {
	return existsSync(file)
		? readFileSync(file, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number)
		: [];
}

/**
 * Those of the pids that are processes that still run. One that ended and that nobody has reaped
 * yet (in a container whose first process does not reap) is not. It asks for all of them at once:
 * the cases run side by side, and all of them stand still while a `ps` runs.
 * @param pids - The pids
 */
function aliveOf(pids: readonly number[]): number[] {
	const { stdout, error } = spawnSync(
		'ps',
		['-o', 'pid=', '-o', 'stat=', '-p', pids.join(',')],
		{ encoding: 'utf8' },
	);
	// Without a `ps` every process would look gone.
	if (error !== undefined) {
		throw error;
	}
	const alive = new Set(
		Array.from(stdout.matchAll(/^[ \t]*(\d+)[ \t]+[^Z\s]/gmu), ([, pid]) => Number(pid)),
	);
	return pids.filter((pid) => alive.has(pid));
}

let count = 0;
/**
 * Writes a script. `start()` in it starts a shell that starts a `sleep`, and returns when both
 * are running (the shell does not keep the process of the script alive); `mark(name)` writes a
 * file that says where the script has got to.
 * @param body - The default export of the script
 */
function scriptOf(body: string) {
	const mark = path.join(dir, `case-${count++}`);
	const script = `${mark}.mjs`;
	marks.push(mark);
	writeFileSync(
		script,
		`import { execSync, spawn } from 'node:child_process';
		import { existsSync, writeFileSync } from 'node:fs';
		const MARK = ${JSON.stringify(mark)};
		writeFileSync(MARK + '.script', String(process.pid));
		const mark = (name) => writeFileSync(MARK + '.' + name, '');
		const start = async (detached = false) => {
			spawn('/bin/sh', ['-c', 'sleep 60 & echo $$ $! > "$0.part" && mv "$0.part" "$0"; wait', MARK], { stdio: 'ignore', detached }).unref();
			while (!existsSync(MARK)) await new Promise((resolve) => setTimeout(resolve, 5));
		};
		const never = () => new Promise(() => { setInterval(() => {}, 1000); });
		export default ${body};`,
	);
	return { script, mark };
}

/**
 * Runs a script here.
 * @param body - The default export of the script
 */
function start(body: string) {
	const { script, mark } = scriptOf(body);
	const run: Run = runScript({
		script,
		pages: [],
		inputDir: '/site/src',
		onLog: () => {},
	});
	return { run, mark };
}

/**
 * Waits for a file a script or a host writes.
 * @param file - The file
 */
async function written(file: string): Promise<void> {
	await waitFor(() => expect(existsSync(file)).toBe(true));
}

/**
 * Waits until the script and what it started are gone.
 * @param mark - The mark of the case
 */
async function allGone(mark: string): Promise<void> {
	const pids = [...pidsIn(`${mark}.script`), ...pidsIn(mark)];
	expect(pids).toHaveLength(3);
	await waitFor(() => expect(aliveOf(pids)).toEqual([]));
}

/** An export whose `read` starts a process and returns, and whose `write` does nothing. */
const WAITS =
	'{ read: async () => { await start(); return []; }, write: async () => {} }';

describe.concurrent('what a script started, when the run ends', () => {
	test('is stopped by a cancel while the script runs', async () => {
		const { run, mark } = start(
			'{ read: async () => { await start(); await never(); } }',
		);
		await written(mark);
		run.cancel();
		expect(await run.done).toEqual({ kind: 'cancelled' });
		await allGone(mark);
	});

	test('is stopped when an import returns', async () => {
		const { run, mark } = start('{ read: async () => { await start(); return []; } }');
		expect(await run.done).toMatchObject({ kind: 'result' });
		await allGone(mark);
	});

	test('is stopped when read throws', async () => {
		const { run, mark } = start(
			'{ read: async () => { await start(); throw new Error("no sheet"); } }',
		);
		expect(await run.done).toMatchObject({ kind: 'failed', message: 'no sheet' });
		await allGone(mark);
	});

	test('is stopped when the script ends by process.exit', async () => {
		const { run, mark } = start(
			'{ read: async () => { await start(); process.exit(0); } }',
		);
		expect(await run.done).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining('exit code 0'),
		});
		await allGone(mark);
	});

	test('is stopped when the script closes the channel', async () => {
		const { run, mark } = start(
			'{ read: async () => { await start(); process.disconnect(); await never(); } }',
		);
		expect(await run.done).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining('the channel to kamado was closed'),
		});
		await allGone(mark);
	});

	test('is stopped by a cancel while the script is blocked', async () => {
		const { run, mark } = start(
			'{ read: async () => { await start(); mark("blocked"); execSync("sleep 30"); } }',
		);
		await written(`${mark}.blocked`);
		run.cancel();
		await allGone(mark);
	});

	test('is stopped by a cancel while an export waits to be asked to write', async () => {
		const { run, mark } = start(WAITS);
		expect(await run.done).toMatchObject({ kind: 'result' });
		run.cancel();
		await allGone(mark);
	});

	test('is stopped when the process of an export ends while it waits', async () => {
		const { run, mark } = start(
			'{ read: async () => { await start(); setTimeout(() => process.exit(0), 50); return []; }, write: async () => {} }',
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		await allGone(mark);
	});

	test('is stopped by a cancel while an export writes', async () => {
		const { run, mark } = start(
			'{ read: () => [], write: async () => { await start(); await never(); } }',
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		const writing = run.write(null, null);
		await written(mark);
		run.cancel();
		expect(await writing).toEqual({ kind: 'cancelled' });
		await allGone(mark);
	});

	test('is stopped when write is done', async () => {
		const { run, mark } = start(
			'{ read: () => [], write: async () => { await start(); } }',
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		expect(await run.write(null, null)).toEqual({ kind: 'written' });
		await allGone(mark);
	});

	test('is stopped when the process of the script ends while what it started holds the channel', async () => {
		const mark = path.join(dir, 'holds-the-channel');
		const childFile = `${mark}.child.mjs`;
		// A stand-in for child.ts: it hands the channel (file descriptor 3) to what it starts.
		writeFileSync(
			childFile,
			`import { spawn } from 'node:child_process';
			import { writeFileSync } from 'node:fs';
			process.on('message', () => {
				const held = spawn('sleep', ['60'], { stdio: ['ignore', 'ignore', 'ignore', 3] });
				writeFileSync(${JSON.stringify(mark)}, String(held.pid));
				process.exit(3);
			});`,
		);
		marks.push(mark);
		const run = runScript({
			script: `${mark}.unused.mjs`,
			pages: [],
			inputDir: '/site/src',
			onLog: () => {},
			childFile,
		});
		expect(await run.done).toMatchObject({ kind: 'failed' });
		const held = pidsIn(mark);
		expect(held).toHaveLength(1);
		await waitFor(() => expect(aliveOf(held)).toEqual([]));
	});

	test('is left running when the script started it in a group of its own (detached)', async () => {
		const { run, mark } = start(
			'{ read: async () => { await start(true); return []; } }',
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		const script = pidsIn(`${mark}.script`);
		expect(script).toHaveLength(1);
		await waitFor(() => expect(aliveOf(script)).toEqual([]));
		const started = pidsIn(mark);
		expect(started).toHaveLength(2);
		expect(aliveOf(started)).toEqual(started);
	});
});

/**
 * Starts a script from a host process, a group of its own as a command run at a terminal is.
 * @param body - The default export of the script
 * @param then - What the host does once it has started the script
 */
function startHosted(body: string, then: string = STAYS) {
	const { script, mark } = scriptOf(body);
	const file = `${mark}.host.mjs`;
	writeFileSync(file, HOST + then);
	const host = spawn(
		process.execPath,
		[file, pathToFileURL(RUNNER).href, script, `${mark}.returned`],
		{ detached: true, stdio: ['ignore', 'inherit', 'inherit'] },
	);
	hosts.push(host);
	return { host, mark };
}

/**
 * Forks `child.ts` from a process of its own and asks it to run a script, for the cases that need
 * a parent that closes the channel, or goes, at a chosen moment.
 * @param body - The default export of the script
 * @param then - What the parent does once it has sent the run (`child` is the forked process)
 * @returns The exit code of the parent, and the mark of the case
 */
async function runFromParent(body: string, then: string) {
	const { script, mark } = scriptOf(body);
	const file = `${mark}.parent.mjs`;
	writeFileSync(
		file,
		`import { fork } from 'node:child_process';
		import { writeFileSync } from 'node:fs';
		const [childFile, script, pid] = process.argv.slice(2);
		const child = fork(childFile, [], { detached: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
		writeFileSync(pid, String(child.pid));
		${then}`,
	);
	marks.push(`${mark}.pid`);
	const parent = spawn(
		process.execPath,
		[file, CHILD, pathToFileURL(script).href, `${mark}.pid`],
		{ stdio: ['ignore', 'inherit', 'inherit'] },
	);
	const [code] = (await once(parent, 'exit')) as [number | null];
	return { code, mark };
}

/** Sends the run to the forked process. */
const SEND_RUN = `child.send({ type: 'run', script, pages: [], inputDir: '/site/src', parentPid: process.pid }`;

describe.concurrent('what a script started, when kamado goes without stopping it', () => {
	test('is stopped when kamado is killed while read runs', async () => {
		const { host, mark } = startHosted(
			'{ read: async () => { await start(); await never(); } }',
		);
		await written(mark);
		host.kill('SIGKILL');
		await allGone(mark);
	});

	test('is stopped when kamado is killed while an export waits to be asked to write', async () => {
		const { host, mark } = startHosted(WAITS, WAITS_FOR_THE_RESULT);
		await written(`${mark}.returned`);
		host.kill('SIGKILL');
		await allGone(mark);
	});

	test('is stopped when kamado is killed while write runs', async () => {
		const { host, mark } = startHosted(
			'{ read: () => [], write: async () => { await start(); await never(); } }',
			ASKS_TO_WRITE,
		);
		await written(mark);
		host.kill('SIGKILL');
		await allGone(mark);
	});

	test('is stopped when Ctrl-C ends a program that has no handler for it', async () => {
		const { host, mark } = startHosted(
			'{ read: async () => { await start(); await never(); } }',
		);
		await written(mark);
		// A terminal sends SIGINT to the whole group in the foreground: the script is not in it.
		process.kill(-host.pid!, 'SIGINT');
		await allGone(mark);
	});

	test('is stopped while the script is blocked', async () => {
		const { host, mark } = startHosted(
			'{ read: async () => { await start(); mark("blocked"); execSync("sleep 30"); } }',
		);
		await written(`${mark}.blocked`);
		host.kill('SIGKILL');
		await allGone(mark);
	});

	test('is stopped when the script ends as soon as kamado goes', async () => {
		const { host, mark } = startHosted(
			'{ read: async () => { await start(); mark("blocked"); const kamado = process.ppid; while (process.ppid === kamado) {} process.exit(0); } }',
		);
		await written(`${mark}.blocked`);
		host.kill('SIGKILL');
		await allGone(mark);
	});

	test('includes the process of the script when kamado goes before it has loaded', async () => {
		const { mark } = startHosted(
			'{ read: async () => { await never(); } }',
			'process.exit(0);',
		);
		await waitFor(() => expect(pidsIn(`${mark}.script`)).toHaveLength(1));
		await waitFor(() => expect(aliveOf(pidsIn(`${mark}.script`))).toEqual([]));
	});

	test('includes a script that had not started when kamado went', async () => {
		const { code, mark } = await runFromParent(
			'{ read: async () => { await never(); } }',
			`${SEND_RUN}, () => process.exit(0));`,
		);
		expect(code).toBe(0);
		const child = pidsIn(`${mark}.pid`);
		expect(child).toHaveLength(1);
		await waitFor(() => expect(aliveOf(child)).toEqual([]));
	});

	test('is stopped when the channel closes a while before kamado is gone', async () => {
		const { code, mark } = await runFromParent(
			'{ read: async (pages, ctx) => { await start(); ctx.log("info", "ready"); await new Promise(() => {}); } }',
			`${SEND_RUN});
			child.once('message', () => {
				child.disconnect();
				setTimeout(() => process.exit(0), 300);
			});`,
		);
		expect(code).toBe(0);
		await allGone(mark);
	});

	test('is stopped when the channel closes while an export waits, with kamado still there', async () => {
		const { script, mark } = scriptOf(WAITS);
		const child = fork(CHILD, [], {
			detached: true,
			stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
		});
		hosts.push(child);
		child.send({
			type: 'run',
			script: pathToFileURL(script).href,
			pages: [],
			inputDir: '/site/src',
			parentPid: process.pid,
		});
		await once(child, 'message');
		child.disconnect();
		await allGone(mark);
	});
});
