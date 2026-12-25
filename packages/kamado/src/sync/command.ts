/**
 * `kamado sync <name|path>` (RFC §13 and §14.2, "同期"): runs the script, shows what its answer
 * would change on the standard error, asks on the terminal, and applies it.
 *
 * Everything it says goes to the standard error, as the log of the script does: the standard
 * output is not a result a program reads. The exit code is 0 when the sync ended (changes
 * applied, none to apply, or declined at the question), 1 when it failed or applied nothing for
 * a reason (the script failed, what it returned cannot be applied, the core refused, there are
 * changes and nobody could confirm them), and 130 when it was cancelled with Ctrl-C. SIGTERM and
 * SIGHUP (the terminal was closed) cancel it too, and the code is 143 or 129: without a handler
 * they would end kamado at once, and the script's process would be left to find that out by
 * itself. A signal that came before anything was applied gives its code also when there was
 * nothing to apply or the answer was no; one that comes once the changes have been applied leaves
 * the code 0: saying 143 would read as nothing applied.
 */
import type { Run } from './runner.js';
import type { SyncChange, SyncChangeKind, SyncSummary } from './types.js';

import { styleText } from 'node:util';

import { checkOutName, writeOutFile } from '../out-file.js';
import { CHANGE_ORDER } from './diff.js';
import {
	displayChange,
	displayFailure,
	displayProblem,
	type DisplayChange,
} from './display.js';
import {
	COUNT_NAMES,
	runSync,
	SyncError,
	type SyncReport,
	type SyncReview,
	type SyncRun,
} from './sync.js';
import { showControls } from './terminal.js';

/** The flags `kamado sync` reads, as `parseArgs` gives them. */
export interface SyncFlags {
	readonly config?: string;
	readonly 'cache-dir'?: string;
	readonly yes?: boolean;
	/** The file the whole list of changes is written to. */
	readonly out?: string;
}

/** What the command needs of its surroundings. */
export interface SyncCommandContext {
	/** The directory a path given on the command line is relative to. */
	readonly cwd: string;
	/** The absolute path of the config file (`--config`, or the one in the cwd). */
	readonly resolveConfig: () => string;
	/** Writes to the standard error. */
	readonly write: (text: string) => void;
	/** Whether the standard input and error are a terminal that can be asked. */
	readonly interactive: boolean;
	/** Asks a question on the terminal and gives the answer typed. Rejects when the question is cancelled. */
	readonly ask: (question: string) => Promise<string>;
	/**
	 * Called when a signal stops the command: the question `ask` waits on is to be cancelled, so
	 * that it rejects (a signal does not end it by itself), and a reader of the output that went
	 * with the terminal is no longer a failure. A context that needs neither leaves it out.
	 */
	readonly onStop?: () => void;
	/** The run that does the work (default: {@link runSync}). */
	readonly run?: (
		configPath: string,
		target: string,
		options: SyncRun,
	) => Promise<SyncReport>;
}

/** The signals that cancel a sync, each with what a shell reports of it: 128 + its number. */
const STOP_SIGNALS = [
	['SIGINT', 130],
	['SIGTERM', 143],
	['SIGHUP', 129],
] as const;

/** The most changes the confirmation lists before it says how many more there are. */
const MAX_LISTED = 200;

/** The most files of unsaved changes the warning names. */
const MAX_NAMED = 20;

/**
 * Counts by kind, in the words of {@link COUNT_NAMES} and in the order of the list.
 * @param counts - How many changes there are of each kind
 * @returns For example `2 deleted, 3 added`, empty when there are none
 */
function kindsText(counts: Readonly<Record<SyncChangeKind, number>>): string {
	return CHANGE_ORDER.filter((kind) => counts[kind] > 0)
		.map((kind) => `${counts[kind]} ${COUNT_NAMES[kind]}`)
		.join(', ');
}

/**
 * How many changes there are of each kind in a list of them.
 * @param changes - The changes
 */
function tally(changes: readonly SyncChange[]): Record<SyncChangeKind, number> {
	const counts: Record<SyncChangeKind, number> = {
		added: 0,
		deleted: 0,
		movedUrl: 0,
		movedFile: 0,
		virtualized: 0,
		materialized: 0,
		meta: 0,
	};
	for (const change of changes) {
		counts[change.kind] += 1;
	}
	return counts;
}

/**
 * How {@link summaryText} shows the summary.
 * @example
 * ```ts
 * // every change, for the file `--out` names
 * const options: SummaryTextOptions = { all: true };
 * // the cut list, which says where the whole one is
 * const cut: SummaryTextOptions = { out: 'maps/sync.txt' };
 * ```
 */
export interface SummaryTextOptions {
	/**
	 * Lists every change and names every file of the warning, with no line about what is left
	 * out (what is written to the file `--out` names). By default the list is cut at 200
	 * changes, and the warning names 20 files.
	 */
	readonly all?: boolean;
	/**
	 * The file the whole list is written to, as it was typed: the line about what is left out
	 * says the list is there. Without it the line tells how to get the list (`--out <file>`).
	 */
	readonly out?: string;
}

/**
 * One change as a line of the confirmation.
 * @param change - A change that is already safe to show
 */
function lineOf(change: DisplayChange): string {
	switch (change.kind) {
		case 'added': {
			const how = change.virtual
				? 'virtual'
				: change.inputPath === null
					? 'file at its URL'
					: change.inputPath;
			return `+ ${change.url} (${how}${change.keys > 0 ? `, ${change.keys} ${change.keys === 1 ? 'key' : 'keys'}` : ''})`;
		}
		case 'deleted': {
			return `- ${change.url}${change.inputPath === null ? '' : ` (${change.inputPath})`}`;
		}
		case 'movedUrl': {
			return `~ ${change.from} -> ${change.to}`;
		}
		case 'movedFile': {
			return `~ ${change.url}: ${change.from ?? '(virtual)'} -> ${change.to}`;
		}
		case 'virtualized': {
			return `~ ${change.url}: ${change.inputPath} -> virtual`;
		}
		case 'materialized': {
			return `~ ${change.url}: virtual -> ${change.inputPath ?? 'a file at its URL'}`;
		}
		case 'meta': {
			const before = change.before === undefined ? '' : `${change.before} -> `;
			return `* ${change.url} ${change.key}: ${before}${change.after ?? '(removed)'}`;
		}
	}
}

/**
 * What to say that the sync did nothing, in the words of its direction (unknown before the
 * confirmation, where a failure cannot tell an import from an export).
 * @param direction - Which way the sync went, when it is known
 * @returns A sentence
 */
function nothingDone(direction: 'import' | 'export' | undefined): string {
	switch (direction) {
		case 'export': {
			return 'Nothing was written.';
		}
		case 'import': {
			return 'Nothing was applied.';
		}
		default: {
			return 'Nothing was changed.';
		}
	}
}

/**
 * The files of a warning as one text.
 * @param files - The files, relative to `dir.input`
 * @param all - Names every one of them, and not {@link MAX_NAMED} with a count of the rest
 */
function namedFiles(files: readonly string[], all: boolean): string {
	const named = (all ? files : files.slice(0, MAX_NAMED)).map((file) =>
		showControls(file),
	);
	const more =
		!all && files.length > MAX_NAMED ? `, and ${files.length - MAX_NAMED} more` : '';
	return `${named.join(', ')}${more}`;
}

/**
 * What to do with the files after an import. `git reset` is not what undoes it: without `--hard`
 * it leaves the files as they are, and `--hard` also loses the changes that are not of the sync
 * and keeps the files the sync added. Why what git cannot bring back is said again: with `--yes`
 * the warning of the confirmation was not shown, and `git restore` does not give back what a
 * file held that was not committed.
 * @param summary - What the sync applied
 */
function afterApply(summary: SyncSummary): string {
	if (summary.gitDidNotAnswer === true) {
		return 'git failed or did not answer in time before the apply, so it is not known which files git can bring back. Check git status before you use git restore.';
	}
	if (summary.gitUnavailable === true) {
		return 'git cannot bring the files back (git is not installed, this is not a repository, or nothing is committed yet).';
	}
	const undo =
		'Look at them with git diff and git status. To undo, use git restore for the changed and deleted files, and delete the files that were added.';
	const { length } = summary.unsaved;
	if (length === 0) {
		return undo;
	}
	const one = length === 1;
	// Every name: there is no other place to read them after the apply.
	return `${undo}\nwarning: git cannot bring back what ${length} ${one ? 'file' : 'files'} held before (not committed, or ignored; paths from dir.input): ${namedFiles(summary.unsaved, true)}. git restore on ${one ? 'it' : 'them'} also discards the changes that were not committed. Leave untracked and ignored files out of git restore: it fails on them. Before you delete an added file, check that it is not where ${one ? 'that file' : 'one of them'} was moved to: it may be the only copy.`;
}

/**
 * The summary as the text the confirmation shows.
 * @param summary - What the sync would change
 * @param review - Which way the sync goes (default: an import, which changes the site)
 * @param options - How much of it to show
 * @returns The lines, each ending with a newline
 * @example
 * ```ts
 * summaryText({ counts: { added: 1, deleted: 0, movedUrl: 0, movedFile: 0, virtualized: 0, materialized: 0, meta: 0 }, changes: [{ kind: 'added', url: '/n/', virtual: true, inputPath: null, keys: 0 }], unsaved: [] });
 * // '1 change:\n+ /n/ (virtual)\n'
 * // every change, and every file of the warning, for the file `--out` names
 * summaryText(summary, undefined, { all: true });
 * ```
 */
export function summaryText(
	summary: SyncSummary,
	review?: SyncReview,
	options: SummaryTextOptions = {},
): string {
	const all = options.all === true;
	const total = summary.changes.length;
	if (review?.direction === 'export' && !review.diffed) {
		return `The script would write ${review.targets} ${review.targets === 1 ? 'page' : 'pages'} outside. No difference can be shown: the script has no read.\n`;
	}
	const lines = [
		review?.direction === 'export'
			? `${total} ${total === 1 ? 'change' : 'changes'} to what is outside:`
			: `${total} ${total === 1 ? 'change' : 'changes'}:`,
	];
	// With one kind the total says it all: the line is for what the total does not tell.
	if (CHANGE_ORDER.filter((kind) => summary.counts[kind] > 0).length > 1) {
		lines.push(`by kind: ${kindsText(summary.counts)}`);
	}
	const listed = all ? summary.changes : summary.changes.slice(0, MAX_LISTED);
	for (const change of listed) {
		lines.push(lineOf(displayChange(change)));
	}
	if (total > listed.length) {
		// Whoever confirms agrees to what is not listed too: say what kinds it is made of.
		lines.push(
			`... and ${total - listed.length} more (${kindsText(tally(summary.changes.slice(listed.length)))}; ${options.out === undefined ? 'all of them: --out <file>' : `all of them are in ${showControls(options.out)}`})`,
		);
	}
	if (summary.gitDidNotAnswer === true) {
		lines.push(
			'warning: git failed or did not answer in time, so it is not known whether these changes can be brought back (check them with git status before you apply them)',
		);
	} else if (summary.gitUnavailable === true) {
		lines.push(
			'warning: git cannot bring these changes back (this is not a repository, nothing is committed yet, or git is not installed)',
		);
	} else if (summary.unsaved.length > 0) {
		lines.push(
			`warning: ${summary.unsaved.length} ${summary.unsaved.length === 1 ? 'file has changes' : 'files have changes'} that git cannot bring back (not committed, or ignored): ${namedFiles(summary.unsaved, all)}`,
		);
	}
	return `${lines.join('\n')}\n`;
}

/**
 * Runs `kamado sync`.
 * @param positionals - The arguments after `sync`: the name of an operation, or the path of a script
 * @param flags - The flags of the command
 * @param context - The cwd, the config, and the terminal
 * @returns The exit code
 * @throws {Error} on a mistake of the command line, or when the config, the pages or the script
 * path cannot be read
 */
export async function syncCommand(
	positionals: readonly string[],
	flags: SyncFlags,
	context: SyncCommandContext,
): Promise<number> {
	if (positionals.length !== 1) {
		throw new Error(
			'sync takes one argument: the name of an operation of ui.syncFunctions, or the path of a script',
		);
	}
	// Before the script runs, which can take a while.
	checkOutName(flags.out);
	const target = positionals[0]!;
	const out = flags.out;
	const yes = flags.yes === true;
	const configPath = context.resolveConfig();
	const run = context.run ?? runSync;
	let running: Run | undefined;
	// The exit code of a sync that a signal or Ctrl-C stopped; unset while nothing did.
	let stopped: number | undefined;
	// Known once the script has been read and the changes are to be confirmed: a failure before that
	// cannot say whether it was an import or an export.
	let direction: 'import' | 'export' | undefined;
	const listening = STOP_SIGNALS.map(([signal, code]) => {
		const stop = (): void => {
			stopped = code;
			running?.cancel();
			context.onStop?.();
		};
		process.on(signal, stop);
		return [signal, stop] as const;
	});
	const unlisten = (): void => {
		for (const [signal, stop] of listening) {
			process.off(signal, stop);
		}
	};
	try {
		const report = await run(configPath, target, {
			// With `--out` the run is not told yes: the file is written when it asks, which is the
			// moment the changes are known, and the answer is yes (see `confirm`).
			yes: yes && out === undefined,
			cacheDir: flags['cache-dir'],
			cwd: context.cwd,
			write: context.write,
			onRun: (r) => {
				running = r;
			},
			confirm: async (summary, review) => {
				direction = review?.direction === 'export' ? 'export' : 'import';
				const wrote = (): void => {
					if (out === undefined) {
						return;
					}
					const total = summary.changes.length;
					context.write(
						review?.direction === 'export' && !review.diffed
							? `Wrote ${showControls(out)}\n`
							: `Wrote ${showControls(out)} (${total} ${total === 1 ? 'change' : 'changes'})\n`,
					);
				};
				if (out !== undefined) {
					// Every change, before any of them is applied or asked about.
					writeOutFile(context.cwd, out, summaryText(summary, review, { all: true }));
				}
				if (yes) {
					wrote();
					return true;
				}
				context.write(summaryText(summary, review, out === undefined ? {} : { out }));
				wrote();
				const writes = review?.direction === 'export';
				if (!context.interactive) {
					throw new Error(
						writes
							? 'there is something to write, and nothing was written: this is not a terminal to confirm it on (pass --yes to write it)'
							: 'there are changes to apply, and nothing was applied: this is not a terminal to confirm them on (pass --yes to apply them)',
					);
				}
				let answer: string;
				try {
					if (stopped !== undefined) {
						throw new Error('stopped before the question');
					}
					answer = await context.ask(
						review?.direction === 'export'
							? review.diffed
								? 'Write these changes outside? [y/N] '
								: `Write ${review.targets} ${review.targets === 1 ? 'page' : 'pages'} outside? [y/N] `
							: 'Apply these changes? [y/N] ',
					);
				} catch {
					// Ctrl-C at the question is a cancel, as it is while the script runs.
					stopped ??= 130;
					throw new SyncError('cancelled', 'the sync was cancelled');
				}
				return /^y(?:es)?$/iu.test(answer.trim());
			},
		});
		switch (report.kind) {
			case 'nochange': {
				context.write(
					report.direction === 'export'
						? 'No changes: what is outside is what the site has.\n'
						: 'No changes: the pages are what the script returned.\n',
				);
				// A signal that came after the script returned is still what ended the command.
				return stopped ?? 0;
			}
			case 'declined': {
				context.write(
					report.direction === 'export'
						? 'Nothing was written.\n'
						: 'Nothing was applied.\n',
				);
				return stopped ?? 0;
			}
			case 'applied': {
				const total = report.summary.changes.length;
				context.write(
					report.direction === 'export'
						? total > 0
							? `Wrote ${total} ${total === 1 ? 'change' : 'changes'} outside.\n`
							: `Wrote ${report.count} ${report.count === 1 ? 'page' : 'pages'} outside.\n`
						: `Applied ${total} ${total === 1 ? 'change' : 'changes'}. ${afterApply(report.summary)}\n`,
				);
				return 0;
			}
		}
	} catch (error) {
		if (stopped !== undefined) {
			context.write(
				error instanceof SyncError && error.phase === 'write'
					? `${styleText('bold', 'Cancelled.')} The script was writing: what is outside may be half written. The site was not changed.\n`
					: `${styleText('bold', 'Cancelled.')} ${nothingDone(direction)}\n`,
			);
			return stopped;
		}
		if (!(error instanceof SyncError)) {
			throw error;
		}
		switch (error.kind) {
			case 'failed': {
				const shown = displayFailure({
					message: error.message,
					stack: error.scriptStack,
				});
				context.write(`${styleText(['bold', 'red'], shown.message)}\n`);
				if (shown.stack !== null) {
					context.write(`${styleText('dim', shown.stack)}\n`);
				}
				context.write(
					error.phase === 'write'
						? 'What is outside may be half written. The site was not changed: run the sync again to write what is left.\n'
						: `${nothingDone(direction)}\n`,
				);
				break;
			}
			case 'invalid': {
				context.write(
					`${styleText(['bold', 'red'], 'The script returned something that cannot be used, so nothing was changed:')}\n`,
				);
				for (const problem of error.problems ?? []) {
					context.write(`  ${displayProblem(problem)}\n`);
				}
				break;
			}
			case 'refused': {
				context.write(`${styleText(['bold', 'red'], showControls(error.message))}\n`);
				for (const failure of error.failures ?? []) {
					context.write(
						`  ${failure.url === null ? '' : `${showControls(failure.url)} `}${failure.op ?? ''}: ${showControls(failure.message)}\n`,
					);
				}
				break;
			}
			default: {
				context.write(`${styleText(['bold', 'red'], showControls(error.message))}\n`);
			}
		}
		return error.kind === 'cancelled' ? 130 : 1;
	} finally {
		unlisten();
	}
}
