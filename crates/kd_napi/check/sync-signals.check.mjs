/**
 * `kamado sync` and `kamado ui` stopped by a signal, through the built addon and the built Node
 * side (RFC §14.2, "同期"). What a command does with a signal is in the unit tests of
 * `command.ts` and of the editor; this is the wiring of `cli.ts`, which they cannot reach: a
 * question that a signal ends, and writes that nobody reads any more once a terminal is closed.
 *
 * The terminal is made up: `isTTY` is set on the streams, and the failure of a write to a closed
 * terminal (EIO) is emitted by hand. A reader that went away (EPIPE) is a real one.
 *
 * Run: `cargo build --release -p kd_napi`, `yarn build`, then
 * `node --test crates/kd_napi/check/sync-signals.check.mjs`. Not named `*.test.*` on purpose so
 * that vitest does not pick it up: it needs the native build.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const cli = path.resolve(
	import.meta.dirname,
	'..',
	'..',
	'..',
	'packages',
	'kamado',
	'dist',
	'cli.js',
);

const PAGE = '---\ntitle: Home\n---\n<p>home</p>\n';
const WITHIN = { timeout: 30_000 };

/** What is loaded before the CLI: the streams say they are a terminal. */
const TERMINAL = `process.stdin.isTTY = true;
process.stderr.isTTY = true;
`;
/** What is loaded before the CLI: a hangup makes the write to the terminal fail as a closed one does. */
const CLOSED = `process.on('SIGHUP', () => {
	process.stderr.emit('error', Object.assign(new Error('write EIO'), { code: 'EIO' }));
});
`;

/**
 * What is loaded before the CLI: the input can be put into raw mode as a terminal can, and fails
 * to leave it as one that is gone does.
 */
const RAW = `process.stdin.setRawMode = function (raw) {
	if (!raw) {
		this.emit('error', Object.assign(new Error('setRawMode ENOENT'), { code: 'ENOENT', syscall: 'setRawMode' }));
	}
	return this;
};
`;

/**
 * What is loaded before the CLI: the process stays for a while after a hangup, so that a second
 * one can be sent once the command has ended.
 */
const LINGERS = `process.once('SIGHUP', () => {
	setTimeout(() => {}, 1000);
});
`;

/**
 * A site with one page, and an import that would change its title.
 * @param t - The test, after which the site is removed
 */
function makeSite(t) {
	const root = mkdtempSync(path.join(tmpdir(), 'kd-signals-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	mkdirSync(path.join(root, 'src'));
	writeFileSync(
		path.join(root, 'kamado.config.jsonc'),
		JSON.stringify({ dir: { input: 'src', output: 'out' } }),
	);
	writeFileSync(path.join(root, 'src', 'index.html'), PAGE);
	writeFileSync(
		path.join(root, 'import.mjs'),
		`export default { read: (pages) => pages.map((p) => ({ url: p.url, meta: { ...p.meta, title: 'Changed' } })) };\n`,
	);
	writeFileSync(path.join(root, 'terminal.mjs'), TERMINAL);
	writeFileSync(path.join(root, 'closed.mjs'), CLOSED);
	writeFileSync(path.join(root, 'lingers.mjs'), LINGERS);
	writeFileSync(path.join(root, 'raw.mjs'), RAW);
	return root;
}

/**
 * Starts the CLI in the site.
 * @param t - The test, after which the process is killed if it still runs
 * @param root - The site
 * @param preload - The modules loaded before the CLI
 * @param args - The arguments of the CLI
 * @returns The process, what it has printed so far, and its end
 */
function start(t, root, preload, args) {
	const imports = preload.flatMap((name) => [
		'--import',
		pathToFileURL(path.join(root, name)).href,
	]);
	const child = spawn(process.execPath, [...imports, cli, ...args], {
		cwd: root,
		stdio: 'pipe',
	});
	t.after(() => child.kill('SIGKILL'));
	const printed = { text: '' };
	for (const stream of [child.stdout, child.stderr]) {
		stream.on('data', (data) => (printed.text += data));
	}
	const exited = once(child, 'exit').then(([code, signal]) => ({ code, signal }));
	return { child, printed, exited };
}

/**
 * Waits until the process has printed a text; fails when it ends without.
 * @param run - What {@link start} gave
 * @param text - What is waited for
 */
async function says(run, text) {
	while (!run.printed.text.includes(text)) {
		const more = await Promise.race([
			once(run.child.stdout, 'data').then(() => true),
			once(run.child.stderr, 'data').then(() => true),
			run.exited.then(() => false),
		]);
		assert.ok(
			more || run.printed.text.includes(text),
			`ended without saying ${text}: ${run.printed.text}`,
		);
	}
}

/** A port nothing listens on. */
async function freePort() {
	const server = createServer();
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port } = server.address();
	server.close();
	await once(server, 'close');
	return port;
}

test(
	'a signal at the question ends the question, and nothing is applied',
	WITHIN,
	async (t) => {
		const root = makeSite(t);
		const run = start(t, root, ['terminal.mjs'], ['sync', './import.mjs']);
		await says(run, '[y/N]');
		run.child.kill('SIGTERM');
		assert.deepEqual(await run.exited, { code: 143, signal: null });
		assert.match(run.printed.text, /Cancelled\./);
		assert.equal(readFileSync(path.join(root, 'src', 'index.html'), 'utf8'), PAGE);
	},
);

test(
	'a write to a closed terminal does not change the exit code of a hangup',
	WITHIN,
	async (t) => {
		const root = makeSite(t);
		const run = start(t, root, ['terminal.mjs', 'closed.mjs'], ['sync', './import.mjs']);
		await says(run, '[y/N]');
		run.child.kill('SIGHUP');
		assert.deepEqual(await run.exited, { code: 129, signal: null });
	},
);

test(
	'a reader of the output that went with the terminal does not change the exit code',
	WITHIN,
	async (t) => {
		const root = makeSite(t);
		const run = start(t, root, ['terminal.mjs'], ['sync', './import.mjs']);
		await says(run, '[y/N]');
		// What `2>&1 | tee log` is when the terminal closes: the reader is gone.
		run.child.stderr.destroy();
		run.child.kill('SIGHUP');
		assert.deepEqual(await run.exited, { code: 129, signal: null });
	},
);

test(
	'a terminal whose input ends before its hangup still ends as a hangup',
	WITHIN,
	async (t) => {
		const root = makeSite(t);
		const run = start(t, root, ['terminal.mjs'], ['sync', './import.mjs']);
		await says(run, '[y/N]');
		run.child.stdin.end();
		// A shell passes the hangup on to its jobs, after the terminal is already closed for them.
		await setTimeout(100);
		run.child.kill('SIGHUP');
		assert.deepEqual(await run.exited, { code: 129, signal: null });
		assert.equal(readFileSync(path.join(root, 'src', 'index.html'), 'utf8'), PAGE);
	},
);

test(
	'a terminal that can no longer leave raw mode does not change how a hangup ends',
	WITHIN,
	async (t) => {
		const root = makeSite(t);
		// The input ends first (a shell passes the hangup on), or the hangup comes first.
		for (const inputEndsFirst of [true, false]) {
			const run = start(t, root, ['terminal.mjs', 'raw.mjs'], ['sync', './import.mjs']);
			await says(run, '[y/N]');
			if (inputEndsFirst) {
				run.child.stdin.end();
				await setTimeout(100);
			}
			run.child.kill('SIGHUP');
			assert.deepEqual(await run.exited, { code: 129, signal: null }, run.printed.text);
		}
	},
);

test('an input that ends at the question, with no signal, cancels', WITHIN, async (t) => {
	const root = makeSite(t);
	const run = start(t, root, ['terminal.mjs'], ['sync', './import.mjs']);
	await says(run, '[y/N]');
	run.child.stdin.end();
	assert.deepEqual(await run.exited, { code: 130, signal: null });
	assert.match(run.printed.text, /Cancelled\./);
	assert.equal(readFileSync(path.join(root, 'src', 'index.html'), 'utf8'), PAGE);
});

test(
	'a hangup said again once the command has ended does not change how it ends',
	WITHIN,
	async (t) => {
		const root = makeSite(t);
		const run = start(t, root, ['terminal.mjs', 'lingers.mjs'], ['sync', './import.mjs']);
		await says(run, '[y/N]');
		run.child.kill('SIGHUP');
		await says(run, 'Cancelled.');
		// What zsh does to a job when its terminal is closed.
		run.child.kill('SIGHUP');
		assert.deepEqual(await run.exited, { code: 129, signal: null });
	},
);

test(
	'kamado ui stops as it does on SIGTERM when its terminal is closed',
	WITHIN,
	async (t) => {
		const root = makeSite(t);
		const port = await freePort();
		const run = start(
			t,
			root,
			['closed.mjs'],
			['ui', '--port', String(port), '--no-open'],
		);
		await says(run, 'Location');
		run.child.kill('SIGHUP');
		assert.deepEqual(await run.exited, { code: 0, signal: null });
	},
);
