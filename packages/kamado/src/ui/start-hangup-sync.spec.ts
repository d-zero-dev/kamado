/**
 * A hangup (the terminal was closed) while a sync runs: the editor stops the script with itself.
 * The core is made up; the script is a real one in a process of its own.
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const core = {
	uiOpen: vi.fn<(config: string, options: string) => string>(),
	uiServer: vi.fn<(handle: string) => string>(),
	uiRefresh: vi.fn<(handle: string) => string>(),
	uiSyncPages: vi.fn<(handle: string) => string>(),
	uiClose: vi.fn<(handle: string) => string>(),
};

vi.mock('../native.js', () => ({ native: () => core }));

const { ui } = await import('./start.js');

let dir: string;
let mark: string;

beforeEach(async () => {
	dir = await mkdtemp(path.join(tmpdir(), 'kamado-ui-hangup-'));
	mark = path.join(dir, 'pid');
	const script = path.join(dir, 'hang.mjs');
	await writeFile(
		path.join(dir, 'index.html'),
		'<meta name="kamado-token" content="__KAMADO_TOKEN__">',
	);
	await writeFile(
		script,
		`import { writeFileSync } from 'node:fs';
		export default {
			read: () => {
				writeFileSync(${JSON.stringify(mark)}, String(process.pid));
				return new Promise(() => { setInterval(() => {}, 1000); });
			},
		};`,
	);
	core.uiOpen.mockReturnValue('h1');
	core.uiRefresh.mockReturnValue('{}');
	core.uiServer.mockReturnValue(
		JSON.stringify({
			port: 3000,
			open: false,
			inputDir: '/s/src',
			outputDir: '/s/out',
			syncFunctions: [{ name: 'hang', label: 'Hang', script }],
		}),
	);
	core.uiSyncPages.mockReturnValue(
		JSON.stringify({
			version: 1,
			overridesHash: null,
			inputDir: '/s/src',
			outputPathField: null,
			warnings: [],
			pages: [],
		}),
	);
	core.uiClose.mockReturnValue('{"warning":null}');
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe('ui and a hangup while a sync runs', () => {
	test('stops the process of the script', async () => {
		const before = process.listeners('SIGHUP');
		const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
		try {
			// The script runs in the directory of the config file, so it must be there.
			const editor = await ui(path.join(dir, 'kamado.config.jsonc'), {
				port: 0,
				open: false,
				uiDir: dir,
				settingsFile: path.join(dir, 'settings.json'),
				write: () => {},
			});
			const screen = await fetch(editor.url);
			const page = await screen.text();
			const started = await fetch(new URL('api/sync/run', editor.url), {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'X-Kamado-Token': /content="([^"]+)"/.exec(page)?.[1] ?? '',
				},
				body: JSON.stringify({ name: 'hang' }),
			});
			expect(started.status).toBe(202);
			await vi.waitFor(() => expect(existsSync(mark)).toBe(true), { timeout: 10_000 });
			const pid = Number(readFileSync(mark, 'utf8'));
			expect(pid).toBeGreaterThan(0);

			// The signal is not raised: the test runner listens for it too.
			const added = process
				.listeners('SIGHUP')
				.filter((listener) => !before.includes(listener));
			for (const listener of added) {
				listener('SIGHUP');
			}

			await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow('ESRCH'), {
				timeout: 10_000,
			});
			await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
			await editor.close();
		} finally {
			exit.mockRestore();
		}
	});
});
