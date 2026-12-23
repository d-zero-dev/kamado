/**
 * `sync()` cancelled by its `signal`: the script is stopped, and the call rejects as a cancelled
 * sync. The core is made up; the scripts are real ones in processes of their own.
 */
import { getEventListeners } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { waitFor } from '../wait-for.test-util.js';

const core = {
	uiOpen: vi.fn<(configPath: string, optionsJson: string) => string>(),
	uiServer: vi.fn<(handle: string) => string>(),
	uiRefresh: vi.fn<(handle: string) => string>(),
	uiSyncPages: vi.fn<(handle: string) => string>(),
	uiClose: vi.fn<(handle: string) => string>(),
};

vi.mock('../native.js', () => ({ native: () => core }));

const { sync } = await import('./sync.js');

let dir: string;
let config: string;
beforeAll(() => {
	dir = mkdtempSync(path.join(tmpdir(), 'kamado-sync-signal-'));
	// The script runs in the directory of the config file, so it must be there.
	config = path.join(dir, 'kamado.config.jsonc');
});
afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
	for (const fn of Object.values(core)) {
		fn.mockReset();
	}
	core.uiOpen.mockReturnValue('h1');
	core.uiServer.mockReturnValue(JSON.stringify({ syncFunctions: [] }));
	core.uiRefresh.mockReturnValue('{}');
	core.uiSyncPages.mockReturnValue(
		JSON.stringify({
			version: 1,
			overridesHash: 'ov',
			inputDir: '/site/src',
			outputPathField: null,
			warnings: [],
			pages: [
				{
					url: '/a/',
					inputPath: '/site/src/a/index.html',
					outputPath: '/site/out/a/index.html',
					fileSlug: 'a',
					filePathStem: '/a/index',
					extension: '.html',
					depth: 1,
					parent: '/',
					virtual: false,
					meta: { title: 'A' },
					hashes: { input: 'hA', sidecar: null },
					locked: {},
				},
			],
		}),
	);
	core.uiClose.mockReturnValue('{"warning":null}');
});

let count = 0;
/**
 * Writes a script. `tell()` in it writes the pid of its process to `mark`, and `never()` does not
 * end.
 * @param body - The default export of the script
 */
function scriptOf(body: string) {
	const mark = path.join(dir, `mark-${count++}`);
	const script = `${mark}.mjs`;
	writeFileSync(
		script,
		`import { renameSync, writeFileSync } from 'node:fs';
		const tell = () => {
			writeFileSync(${JSON.stringify(`${mark}.part`)}, String(process.pid));
			renameSync(${JSON.stringify(`${mark}.part`)}, ${JSON.stringify(mark)});
		};
		const never = () => new Promise(() => { setInterval(() => {}, 1000); });
		export default ${body};`,
	);
	return { script, mark };
}

/**
 * Waits until the script has told its pid.
 * @param mark - The file it tells it in
 */
async function pidOf(mark: string): Promise<number> {
	await waitFor(() => expect(existsSync(mark)).toBe(true));
	return Number(readFileSync(mark, 'utf8'));
}

/**
 * Waits until the process is gone.
 * @param pid - Its pid
 */
async function gone(pid: number): Promise<void> {
	await waitFor(() => expect(() => process.kill(pid, 0)).toThrow('ESRCH'));
}

describe('sync with a signal', () => {
	test('rejects without opening the site when the signal was aborted before the call', async () => {
		const { script, mark } = scriptOf('{ read: () => { tell(); return []; } }');
		const stop = new AbortController();
		stop.abort();
		await expect(
			sync(config, script, { yes: true, signal: stop.signal }),
		).rejects.toMatchObject({ name: 'SyncError', kind: 'cancelled' });
		expect(core.uiOpen).not.toHaveBeenCalled();
		expect(existsSync(mark)).toBe(false);
	});

	test('stops the script that reads and rejects as cancelled', async () => {
		const { script, mark } = scriptOf('{ read: () => { tell(); return never(); } }');
		const stop = new AbortController();
		const running = sync(config, script, { yes: true, signal: stop.signal });
		const pid = await pidOf(mark);
		stop.abort();
		await expect(running).rejects.toMatchObject({
			name: 'SyncError',
			kind: 'cancelled',
		});
		await gone(pid);
	});

	test('stops the script that writes and says so in the phase', async () => {
		const { script, mark } = scriptOf(
			'{ read: () => [], write: () => { tell(); return never(); } }',
		);
		const stop = new AbortController();
		const running = sync(config, script, { yes: true, signal: stop.signal });
		const pid = await pidOf(mark);
		stop.abort();
		await expect(running).rejects.toMatchObject({ kind: 'cancelled', phase: 'write' });
		await gone(pid);
	});

	test('takes its listener off the signal when the sync ends', async () => {
		const { script } = scriptOf('{ read: (pages) => pages }');
		const stop = new AbortController();
		const outcome = await sync(config, script, { yes: true, signal: stop.signal });
		expect(outcome.applied).toBe(false);
		expect(getEventListeners(stop.signal, 'abort')).toEqual([]);
	});
});
