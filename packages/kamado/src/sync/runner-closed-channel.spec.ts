/**
 * What `runner.ts` does with a child that closes its end of the channel: the parent can no longer
 * hear from it, so it stops the process when it sees the channel close, if it has not ended, and the
 * run fails. A process that ended closes the channel too, and keeps its exit code. The first group
 * uses a stand-in for `child.ts` (`RunRequest.childFile`), which closes the channel when it likes;
 * the second runs the real `child.ts` with a script that calls `process.disconnect()` itself.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { waitFor } from '../wait-for.test-util.js';
import { runScript, type RunRequest } from './runner.js';

let dir: string;
beforeAll(() => {
	dir = mkdtempSync(path.join(tmpdir(), 'kamado-sync-runner-closed-channel-'));
});
afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** What an export sends as its result (the process then waits to be asked to write). */
const EXPORT_RESULT = `{ type: 'result', json: JSON.stringify({ direction: 'export', select: null, read: null }) }`;

/** What a failure says of a process that was stopped because its channel closed. */
const CHANNEL_CLOSED = 'the channel to kamado was closed';

let count = 0;
/**
 * Starts a run whose child process is the given program, which writes its pid beside its file.
 * @param childBody - What the stand-in child does with each message
 * @param extra - More of the request
 */
function runWith(childBody: string, extra: Partial<RunRequest> = {}) {
	const childFile = path.join(dir, `child-${count++}.mjs`);
	writeFileSync(
		childFile,
		[
			`import { writeFileSync } from 'node:fs';`,
			`writeFileSync(${JSON.stringify(`${childFile}.pid`)}, String(process.pid));`,
			`process.on('message', (message) => {`,
			childBody,
			`});`,
		].join('\n'),
	);
	const run = runScript({
		script: path.join(dir, 'unused.mjs'),
		pages: [],
		inputDir: '/site/src',
		onLog: () => {},
		childFile,
		...extra,
	});
	return { run, childFile };
}

/**
 * Whether the process whose pid was written beside the given file is still a process.
 * @param file - The file of the stand-in child or of the script
 */
function isAlive(file: string): boolean {
	const pid = Number(readFileSync(`${file}.pid`, 'utf8'));
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
			return false;
		}
		throw error;
	}
}

describe('a stand-in child that closes its channel and stays alive', () => {
	test('fails the write that was sent before the channel closed, and is stopped', async () => {
		// The write is sent, then the channel is closed and nothing comes back: waiting for the
		// process to end would be waiting for ever.
		const { run, childFile } = runWith(
			`if (message.type === 'run') { process.send(${EXPORT_RESULT}); }
			if (message.type === 'write') { process.disconnect(); }
			setInterval(() => {}, 1000);`,
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		expect(await run.write(null, null)).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining(
				`the script ended before it finished writing (signal SIGKILL; ${CHANNEL_CLOSED}`,
			),
		});
		await waitFor(() => expect(isAlive(childFile)).toBe(false));
	});

	test('fails the run when it closed the channel before it returned, and is stopped', async () => {
		const { run, childFile } = runWith(
			`if (message.type === 'run') { process.disconnect(); }
			setInterval(() => {}, 1000);`,
		);
		expect(await run.done).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining(
				`the script ended before it returned (signal SIGKILL; ${CHANNEL_CLOSED}`,
			),
		});
		await waitFor(() => expect(isAlive(childFile)).toBe(false));
	});

	test('is told as gone when it closed the channel while it waited to be asked to write, and the write is not sent', async () => {
		const onGone = vi.fn();
		const { run, childFile } = runWith(
			`if (message.type === 'run') {
				process.send(${EXPORT_RESULT}, () => process.disconnect());
			}
			setInterval(() => {}, 1000);`,
			{ onGone },
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		await waitFor(() => expect(onGone).toHaveBeenCalledTimes(1));
		expect(onGone.mock.calls[0]![0]).toMatchObject({
			message: expect.stringContaining('the script ended while it waited to write'),
		});
		expect(await run.write(null, null)).toMatchObject({
			kind: 'gone',
			message: expect.stringContaining('the script ended before it was asked to write'),
		});
		await waitFor(() => expect(isAlive(childFile)).toBe(false));
	});
});

describe('a stand-in child that ends by itself', () => {
	test('keeps its exit code in the failure, whatever the channel did', async () => {
		const { run } = runWith(`if (message.type === 'run') { process.exit(3); }`);
		const outcome = await run.done;
		expect(outcome).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining('exit code 3'),
		});
		expect(outcome).toMatchObject({
			message: expect.not.stringContaining(CHANNEL_CLOSED),
		});
	});
});

let scripts = 0;
/**
 * Starts the real `child.ts` with the given script, which writes its pid beside it.
 * @param body - The default export of the script
 * @param extra - More of the request
 */
function runScriptWith(body: string, extra: Partial<RunRequest> = {}) {
	const script = path.join(dir, `script-${scripts++}.mjs`);
	writeFileSync(
		script,
		`import { writeFileSync } from 'node:fs';
		writeFileSync(${JSON.stringify(`${script}.pid`)}, String(process.pid));
		export default ${body};`,
	);
	const run = runScript({
		script,
		pages: [],
		inputDir: '/site/src',
		onLog: () => {},
		...extra,
	});
	return { run, script };
}

describe('a script that calls process.disconnect() itself', () => {
	test('is stopped when it goes on in select or read, and the run fails', async () => {
		const { run, script } = runScriptWith(
			`{ read: async () => { process.disconnect(); setInterval(() => {}, 1000); await new Promise(() => {}); } }`,
		);
		expect(await run.done).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining(
				`the script ended before it returned (signal SIGKILL; ${CHANNEL_CLOSED}`,
			),
		});
		await waitFor(() => expect(isAlive(script)).toBe(false));
	});

	test('is stopped when it goes on in write, and the write fails', async () => {
		const { run, script } = runScriptWith(
			`{ read: () => [], write: async () => { process.disconnect(); setInterval(() => {}, 1000); await new Promise(() => {}); } }`,
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		expect(await run.write(null, null)).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining(
				`the script ended before it finished writing (signal SIGKILL; ${CHANNEL_CLOSED}`,
			),
		});
		await waitFor(() => expect(isAlive(script)).toBe(false));
	});

	test('fails the run when it returns after it disconnected: nothing it returns can arrive', async () => {
		const { run } = runScriptWith(
			`{ read: async () => { process.disconnect(); return []; } }`,
		);
		expect(await run.done).toMatchObject({
			kind: 'failed',
			message: expect.stringMatching(
				/^the script ended before it returned \((exit code \d+|signal SIGKILL; .+)\)$/,
			),
		});
	});

	test('is told as gone while an export waits to be asked to write', async () => {
		const onGone = vi.fn();
		const { run } = runScriptWith(
			`{ read: () => { setTimeout(() => process.disconnect(), 20); return []; }, write: async () => {} }`,
			{ onGone },
		);
		expect(await run.done).toMatchObject({ kind: 'result' });
		await waitFor(() => expect(onGone).toHaveBeenCalledTimes(1));
		expect(onGone.mock.calls[0]![0]).toMatchObject({
			message: expect.stringContaining('the script ended while it waited to write'),
		});
	});
});
