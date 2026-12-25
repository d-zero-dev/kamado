import { beforeEach, expect, test, vi } from 'vitest';

import { waitFor } from '../wait-for.test-util.js';

const escape = String.fromCodePoint(27);

const { listen, closeServer, closeRenderer } = vi.hoisted(() => ({
	listen: vi.fn<() => Promise<unknown[]>>(),
	closeServer: vi.fn<() => Promise<void>>(),
	closeRenderer: vi.fn<() => Promise<void>>(),
}));

vi.mock('../native.js', () => ({
	native: () => ({
		serveOpen: () =>
			JSON.stringify({
				devServer: {
					host: 'localhost',
					port: 3000,
					startPath: '/',
					proxy: {},
					open: false,
				},
				inputDir: '/site',
			}),
	}),
}));

vi.mock('../data-files.js', () => ({
	readDataPlan: () => ({}),
	DataFiles: class {
		executed() {
			return [];
		}

		start() {
			return Promise.resolve();
		}
	},
}));

// The request is not the point: its log line is.
vi.mock('./app.js', () => ({
	createApp: (
		_description: unknown,
		_runtime: unknown,
		options: { onRequest: (log: unknown) => void },
	) => {
		options.onRequest({
			pathname: '/main.css',
			kind: 'style',
			status: 500,
			ms: 1,
			error: `cannot resolve @import "${escape}[2J"\n    at main.css`,
		});
		return { app: { fetch: () => {} }, close: closeRenderer };
	},
}));

vi.mock('./listen.js', () => ({
	close: closeServer,
	listen,
	listenAddresses: () => [],
	urlHost: (host: string) => host,
}));

const { start } = await import('./start.js');

beforeEach(() => {
	listen.mockRejectedValue(new Error('stop'));
	closeServer.mockResolvedValue();
	closeRenderer.mockResolvedValue();
});

// An error quotes text of the site's files, so what it quotes must not drive the terminal,
// and its lines stay lines.
test('spells out the control characters of each line of the error of a request', async () => {
	let output = '';
	await expect(
		start('/site/kamado.config.jsonc', {
			write: (text) => {
				output += text;
			},
		}),
	).rejects.toThrow('stop');

	expect(output).toContain('cannot resolve @import "\\x1B[2J"\n    at main.css');
});

test('spells them out of the error of letting the renderer go when the start fails', async () => {
	closeRenderer.mockRejectedValue(new Error(`renderer ${escape}[2J`));
	let output = '';

	await expect(
		start('/site/kamado.config.jsonc', {
			write: (text) => {
				output += text;
			},
		}),
	).rejects.toThrow('stop');

	expect(output).toContain('renderer \\x1B[2J');
});

test('spells them out of the error of stopping', async () => {
	listen.mockResolvedValue([{}]);
	closeServer.mockRejectedValue(new Error(`closing ${escape}[2J`));
	let stop: (() => void) | undefined;
	const once = vi.spyOn(process, 'once').mockImplementation((event, listener) => {
		if (event === 'SIGINT') {
			stop = listener as () => void;
		}
		return process;
	});
	const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
	let output = '';
	await start('/site/kamado.config.jsonc', {
		write: (text) => {
			output += text;
		},
	});
	once.mockRestore();

	stop!();

	await waitFor(() => {
		expect(exit).toHaveBeenCalled();
	});
	expect(output).toContain('closing \\x1B[2J');
	exit.mockRestore();
});
