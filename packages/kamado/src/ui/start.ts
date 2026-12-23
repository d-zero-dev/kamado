import type { SyncFunctionConfig } from '../sync/sync.js';
import type { ServerType } from '@hono/node-server';

import { randomBytes } from 'node:crypto';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { styleText } from 'node:util';

import { createAdaptorServer } from '@hono/node-server';

import { assertKnownOptions } from '../known-options.js';
import { native } from '../native.js';
import { close as closeServer, listen, listenAddresses } from '../server/listen.js';
import { openBrowser } from '../server/start.js';
import { createSyncController, type SyncController } from '../sync/controller.js';
import { showControlsByLine } from '../sync/terminal.js';

import { createUiApp } from './app.js';
import { cachedReadGit } from './git.js';
import { createHeadDiff } from './head-diff.js';
import { scrub } from './paths.js';
import { createSettingsStore, defaultSettingsFile } from './settings.js';

/**
 * A file as the screen names it: relative to a directory, with `/`. A file outside the directory
 * is named by its own name, so that no path of the machine goes to the screen.
 * @param root - The directory (the one of the config file)
 * @param file - The absolute path of the file
 * @example
 * ```ts
 * relativeFile('/site', '/site/data/pages.overrides.json'); // 'data/pages.overrides.json'
 * relativeFile('/site', '/elsewhere/p.json'); // 'p.json'
 * ```
 */
export function relativeFile(root: string, file: string): string {
	const relative = path.relative(root, file);
	return relative === '' ||
		relative === '..' ||
		relative.startsWith(`..${path.sep}`) ||
		path.isAbsolute(relative)
		? path.basename(file)
		: relative.split(path.sep).join('/');
}

/** Options of {@link ui}. */
export interface UiOptions {
	/**
	 * The port to listen on, 0 to 65535 (`0` takes a free port, for a program that reads it
	 * from `url`; the command line takes 1 to 65535). The default is the port of `devServer`,
	 * plus one.
	 */
	readonly port?: number;
	/** Open the screen in the default browser. The default is `devServer.open`. */
	readonly open?: boolean;
	/**
	 * The cache directory (the same as `build`'s `cacheDir`): a relative path is relative to the
	 * directory of the config file.
	 */
	readonly cacheDir?: string;
	/** Where lines of the log go (default: stdout). */
	readonly write?: (text: string) => void;
	/**
	 * The directory of the built screen (`index.html` and `assets/`). The default is
	 * `dist/ui` of the package; a program has no reason to set it.
	 */
	readonly uiDir?: string;
	/**
	 * The file the screen keeps its settings in (RFC section 14.2). The default is
	 * `~/.config/kamado/ui-settings.json` (or the file `KAMADO_UI_SETTINGS` names); a program
	 * has little reason to set it.
	 */
	readonly settingsFile?: string;
}

/**
 * Keys {@link ui} reads. Kept next to {@link UiOptions} so a new field is either allowed
 * here or refused as `unknown option`.
 */
export const UI_OPTION_KEYS = [
	'port',
	'open',
	'cacheDir',
	'write',
	'uiDir',
	'settingsFile',
] as const satisfies readonly (keyof UiOptions)[];

/** A running editor. */
export interface RunningUi {
	/** Where it listens (the address of the screen). */
	readonly url: string;
	/** Stops the server and lets the editor of the core go, writing the plan cache. */
	readonly close: () => Promise<void>;
}

/**
 * The directory of the built screen: `dist/ui`, the one this module (`dist/ui/start.js`) is in.
 * The screen is bundled into `index.html` and `assets/` there, next to the compiled server code.
 */
const UI_DIR = path.dirname(fileURLToPath(import.meta.url));

/**
 * Starts the editor of the pages of the project of `configPath` (RFC section 14.2): plans the
 * site, listens on the loopback, and serves the screen.
 *
 * Nothing is rendered and the dev server is not started; a page that was edited shows in a
 * running `kamado server` when its browser is reloaded. The site is read when the editor
 * opens and when the screen asks to read it again (when it is opened again, after a move of a
 * URL, and by its button): files changed by other means appear then, and an edit of a file
 * that changed since it was read is refused rather than written over.
 *
 * On SIGINT, SIGTERM and SIGHUP (the terminal was closed) the server stops, the script of a sync
 * is stopped with what it started, the editor is released and the process exits (`start()` of the
 * dev server stops and exits on SIGINT and SIGTERM). Unlike `start()`, a second signal while the
 * first is still waiting for connections to end releases the editor at once and exits with
 * 1, so that the plan cache is written even when a browser tab keeps its connection open. A
 * SIGHUP while already stopping is ignored: a closed terminal can say it twice.
 * @param configPath - Absolute path of `kamado.config.jsonc`
 * @param options - Port, browser and cache options
 * @returns Resolves when the server listens
 * @throws {Error} when the config is invalid, the site cannot be planned, the port cannot be
 * used, or `options` has a key that is not in {@link UI_OPTION_KEYS} (`unknown option: <key>`)
 * @example
 * ```ts
 * const editor = await ui('/site/kamado.config.jsonc', { open: false });
 * console.log(editor.url); // http://localhost:3001/
 * await editor.close();
 * ```
 */
export async function ui(
	configPath: string,
	options: UiOptions = {},
): Promise<RunningUi> {
	assertKnownOptions(options, UI_OPTION_KEYS);
	const write = options.write ?? ((text: string) => process.stdout.write(text));
	const core = native();
	const handle = core.uiOpen(
		configPath,
		JSON.stringify(options.cacheDir === undefined ? {} : { cacheDir: options.cacheDir }),
	);
	let released = false;
	const release = (): void => {
		if (released) {
			return;
		}
		released = true;
		const { warning } = JSON.parse(core.uiClose(handle)) as { warning: string | null };
		if (warning !== null) {
			write(`${showControlsByLine(warning)}\n`);
		}
	};

	let servers: ServerType[];
	let sync: SyncController | undefined;
	let url: string;
	let open: boolean;
	let wanted = options.port;
	try {
		const dev = JSON.parse(core.uiServer(handle)) as {
			port: number;
			open: boolean;
			inputDir: string;
			outputDir: string;
			/**
			 * The file of `pages.overrides`. It is read as absent when the core does not say it: the
			 * screen then names no such file, and everything else works as it did.
			 */
			overrides?: string | null;
			/**
			 * The operations of `ui.syncFunctions`. Read as none when the core does not say it: the
			 * screen then has no button, and everything else works as it did.
			 */
			syncFunctions?: SyncFunctionConfig[];
			/**
			 * `ui.defaultKeyOrder` and `ui.defaultFixedKeys`, as written, or `null` when the config
			 * does not write them. Read as not written when the core does not say it: the screen
			 * then lays the columns out by its own defaults (the fixed columns, then the keys by
			 * name, with the URL pinned).
			 */
			defaultKeyOrder?: string[] | null;
			defaultFixedKeys?: string[] | null;
		};
		const port = options.port ?? dev.port + 1;
		wanted = port;
		if (!Number.isInteger(port) || port < 0 || port > 65_535) {
			throw new Error(
				options.port === undefined
					? `the port after devServer.port (${dev.port}) is out of range: give one with --port`
					: `port ${port} cannot be used (--port takes 1 to 65535)`,
			);
		}
		open = options.open ?? dev.open;
		// The project is told by the real path of its config file, as the command line finds it
		// (a link to the project would otherwise be another project).
		let project = configPath;
		try {
			project = realpathSync(configPath);
		} catch {
			// Not there: the editor of the core has failed already, so this is the path as given.
		}
		const settingsFile = options.settingsFile ?? defaultSettingsFile();
		const settings = createSettingsStore(settingsFile, project);
		const { warning: settingsWarning } = await settings.open();
		if (settingsWarning !== null) {
			// The terminal is the owner's: the file is named in full here, and by its name only
			// on the screen.
			write(`${showControlsByLine(`warning: ${settingsWarning} (${settingsFile})`)}\n`);
		}
		const roots = {
			rootDir: path.dirname(configPath),
			inputDir: dev.inputDir,
			outputDir: dev.outputDir,
		};
		sync = createSyncController({
			editor: { handle, ...core },
			functions: dev.syncFunctions ?? [],
			cwd: path.dirname(configPath),
			scrub: (text) => scrub(text, roots),
		});
		const app = createUiApp(
			{
				handle,
				uiPages: (h, q) => core.uiPages(h, q),
				uiValues: (h, q) => core.uiValues(h, q),
				uiRefresh: (h) => core.uiRefresh(h),
				uiEdit: (h, e) => core.uiEdit(h, e),
			},
			{
				uiDir: options.uiDir ?? UI_DIR,
				token: randomBytes(32).toString('base64url'),
				settings,
				git: cachedReadGit(path.dirname(configPath)),
				head: createHeadDiff({ cwd: path.dirname(configPath), core, handle }),
				columnDefaults: {
					...(Array.isArray(dev.defaultKeyOrder) ? { order: dev.defaultKeyOrder } : {}),
					...(Array.isArray(dev.defaultFixedKeys)
						? { pinned: dev.defaultFixedKeys }
						: {}),
				},
				overridesFile:
					typeof dev.overrides === 'string'
						? relativeFile(path.dirname(configPath), dev.overrides)
						: null,
				roots,
				sync,
			},
		);
		servers = await listen(
			() => createAdaptorServer({ fetch: app.fetch, hostname: 'localhost' }),
			listenAddresses('localhost'),
			port,
		);
		const bound = servers[0]?.address();
		const actual = typeof bound === 'object' && bound !== null ? bound.port : port;
		url = `http://localhost:${actual}/`;
	} catch (error) {
		sync?.close();
		release();
		const { code, address } = (error ?? {}) as NodeJS.ErrnoException & {
			address?: string;
		};
		const on = address === undefined ? '' : ` on ${address}`;
		throw code === 'EADDRINUSE'
			? new Error(`port ${wanted ?? '?'} is already in use${on} (--port)`, {
					cause: error,
				})
			: error;
	}

	const closeServers = () =>
		Promise.all(servers.map((server) => closeServer(server, true)));
	write(
		`\n  ${styleText(['bold', 'greenBright'], 'Kamado UI')}\n\n` +
			`  ${styleText('blue', 'Location')}: ${styleText('bold', url)}\n\n`,
	);

	let stopping = false;
	const shutdown = (signal: NodeJS.Signals) => {
		// What a sync started runs in a process of its own, and must not outlive the editor.
		sync?.close();
		if (stopping) {
			if (signal === 'SIGHUP') {
				// A closed terminal can say it twice (zsh does, to its jobs): not a second request.
				return;
			}
			// A second signal: the first is waiting on connections that do not end. The
			// plan cache is still written before the process goes.
			release();
			process.exit(1);
		}
		stopping = true;
		void closeServers()
			.catch((error: unknown) => {
				const message = error instanceof Error ? error.message : String(error);
				write(`${showControlsByLine(message)}\n`);
			})
			.then(() => {
				release();
				process.exit(0);
			});
	};
	process.on('SIGINT', shutdown);
	process.on('SIGTERM', shutdown);
	process.on('SIGHUP', shutdown);

	if (open) {
		openBrowser(url);
	}

	return {
		url,
		close: async () => {
			process.off('SIGINT', shutdown);
			process.off('SIGTERM', shutdown);
			process.off('SIGHUP', shutdown);
			sync?.close();
			await closeServers();
			release();
		},
	};
}
