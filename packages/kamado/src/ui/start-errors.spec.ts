import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { waitFor } from '../wait-for.test-util.js';

const escape = String.fromCodePoint(27);

const { uiClose, closeServer } = vi.hoisted(() => ({
	uiClose: vi.fn<() => string>(),
	closeServer: vi.fn<() => Promise<void>>(),
}));

vi.mock('../native.js', () => ({
	native: () => ({
		uiOpen: () => 'h1',
		uiServer: () =>
			JSON.stringify({
				port: 3000,
				open: false,
				inputDir: '/s/src',
				outputDir: '/s/out',
			}),
		uiClose,
	}),
}));

vi.mock('../server/listen.js', () => ({
	close: closeServer,
	listen: () => Promise.resolve([{ address: () => ({ port: 3001 }) }]),
	listenAddresses: () => [],
}));

const { ui } = await import('./start.js');

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(path.join(tmpdir(), 'kamado-ui-errors-'));
	uiClose.mockReturnValue('{"warning":null}');
	closeServer.mockResolvedValue();
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/**
 * Starts the editor over the fake core.
 * @param settingsFile - Where the settings of the editor are
 * @returns The editor, and what it has written so far
 */
async function start(settingsFile = path.join(dir, 'ui-settings.json')) {
	let written = '';
	const editor = await ui('/s/kamado.config.jsonc', {
		port: 0,
		open: false,
		uiDir: dir,
		settingsFile,
		write: (text) => {
			written += text;
		},
	});
	return { editor, output: () => written };
}

// What goes to the terminal must not drive it, whatever it quotes.
test('spells out the control characters of the error of stopping', async () => {
	closeServer.mockRejectedValue(new Error(`closing ${escape}[2J`));
	const on = process.on.bind(process);
	let stop: (() => void) | undefined;
	const listened = vi.spyOn(process, 'on').mockImplementation((event, listener) => {
		if (event === 'SIGINT') {
			stop = listener as () => void;
			return process;
		}
		return event === 'SIGTERM' ? process : on(event, listener);
	});
	const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
	const { output } = await start();
	listened.mockRestore();

	stop!();

	await waitFor(() => {
		expect(exit).toHaveBeenCalled();
	});
	expect(output()).toContain('closing \\x1B[2J');
	exit.mockRestore();
});

test('spells out the control characters of the warning of letting the editor go', async () => {
	uiClose.mockReturnValue(JSON.stringify({ warning: `plan cache: ${escape}[2J` }));
	const { editor, output } = await start();

	await editor.close();

	expect(output()).toContain('plan cache: \\x1B[2J');
});

test('spells out the control characters of the warning about the settings', async () => {
	const settings = path.join(dir, `d${escape}`);
	await mkdir(settings);
	await writeFile(path.join(settings, 'ui-settings.json'), '{');

	const { editor, output } = await start(path.join(settings, 'ui-settings.json'));
	await editor.close();

	expect(output()).toContain('warning: ui-settings.json could not be read');
	expect(output()).toContain('d\\x1B');
	expect(output()).not.toContain(`d${escape}`);
});
