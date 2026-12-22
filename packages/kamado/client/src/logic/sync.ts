import type {
	SyncFunction,
	SyncKind,
	SyncLogLine,
	SyncState,
	SyncStatus,
} from '../types.js';

import type { Translate } from '../i18n/translate.js';

import { resolveLabel } from './labels.js';

/**
 * The name of an operation on the screen: its label in the language of the screen, then in
 * English, then its name (RFC §14.2: the same rule as the label of a key, with the name where a
 * key would be shown instead).
 * @param operation - An operation of `ui.syncFunctions`
 * @param language - The language of the screen
 * @example
 * ```ts
 * operationLabel({ name: 'import', label: { ja: '取り込む', en: 'Import' } }, 'ja'); // '取り込む'
 * operationLabel({ name: 'import', label: { fr: 'Importer' } }, 'ja'); // 'import'
 * ```
 */
export function operationLabel(operation: SyncFunction, language: string): string {
	return resolveLabel(operation.label, language) ?? operation.name;
}

/**
 * How a sync that changed something ended: applied (an import), or written out (an export).
 * @example
 * ```ts
 * const end: AppliedSync = { kind: 'applied', name: 'Import', count: 2, direction: 'import', gitUnavailable: false, unsaved: { total: 0, listed: [] } };
 * ```
 */
export interface AppliedSync {
	readonly kind: 'applied';
	readonly name: string;
	readonly count: number;
	readonly direction?: 'import' | 'export';
	/** git is not known to be able to bring back the files an import changed (RFC §14.2). */
	readonly gitUnavailable: boolean;
	/** git did not answer: whether it can bring the files back is not known. */
	readonly gitDidNotAnswer?: boolean;
	/** The files of an import whose content from before git cannot bring back. */
	readonly unsaved: { readonly total: number; readonly listed: readonly string[] };
}

/**
 * What to tell of a sync that the server says is applied.
 * @param name - The name of the operation on the screen
 * @param state - The state of the sync, whose status is `applied`
 * @returns What the screen says it from
 * @example
 * ```ts
 * appliedEnd('Import', state); // { kind: 'applied', name: 'Import', count: 2, direction: 'import', gitUnavailable: false, unsaved: { total: 0, listed: [] } }
 * ```
 */
export function appliedEnd(name: string, state: SyncState): AppliedSync {
	return {
		kind: 'applied',
		name,
		count: state.applied?.count ?? 0,
		direction: state.direction,
		gitUnavailable: state.summary?.gitUnavailable === true,
		...(state.summary?.gitDidNotAnswer ? { gitDidNotAnswer: true } : {}),
		unsaved: state.summary?.unsaved ?? { total: 0, listed: [] },
	};
}

/**
 * Whether the line of an applied sync says that git may not bring something back. The screen
 * then also keeps it where it is not replaced by what is said next.
 * @param end - Which way the sync went, and what git can bring back
 * @example
 * ```ts
 * appliedWarns({ direction: 'import', gitUnavailable: true, unsaved: { total: 0, listed: [] } }); // true
 * ```
 */
export function appliedWarns(
	end: Pick<AppliedSync, 'direction' | 'gitUnavailable' | 'gitDidNotAnswer' | 'unsaved'>,
): boolean {
	return (
		end.direction !== 'export' &&
		(end.gitUnavailable || end.gitDidNotAnswer === true || end.unsaved.total > 0)
	);
}

/**
 * The line that says a sync was applied, and after an import how to put the files back. An export
 * leaves the files of the site as they are, so it says nothing of git.
 * @param end - How the sync ended
 * @param t - The messages in the language of the screen
 * @returns The line
 * @example
 * ```ts
 * appliedStatus(appliedEnd('Import', state), t); // 'Applied “Import” (2 edit(s)). Look at the result with git diff and git status. …'
 * ```
 */
export function appliedStatus(end: AppliedSync, t: Translate): string {
	const values = { name: end.name, count: end.count };
	if (end.direction === 'export') {
		return t('sync.exported', values);
	}
	if (end.gitDidNotAnswer) {
		return t('sync.appliedGitDidNotAnswer', values);
	}
	if (end.gitUnavailable) {
		return t('sync.appliedNoGit', values);
	}
	const { total, listed } = end.unsaved;
	if (total === 0) {
		return t('sync.applied', values);
	}
	const separator = t('sync.nameSeparator');
	const more =
		total > listed.length
			? `${separator}${t('sync.unsavedMore', { count: total - listed.length })}`
			: '';
	return t('sync.appliedUnsaved', {
		...values,
		files: total,
		names: `${listed.join(separator)}${more}`,
	});
}

/**
 * Whether a sync has ended: it will not change any more by itself.
 * @param status - How the sync stands
 */
export function isFinished(status: SyncStatus): boolean {
	return status !== 'running' && status !== 'writing';
}

/** The kinds of change that always have a tab, in the order they are shown. */
const ALWAYS: readonly SyncKind[] = ['deleted', 'movedUrl', 'added', 'meta'];

/** The kinds that have a tab only when there is a change of that kind. */
const WHEN_ANY: readonly SyncKind[] = ['movedFile', 'virtualized', 'materialized'];

/** A tab of the list of changes. */
export interface SyncTab {
	readonly kind: SyncKind;
	readonly count: number;
	/** No change of this kind: the tab is shown, faint, and cannot be chosen. */
	readonly disabled: boolean;
}

/**
 * The tabs of the list of changes: removed, URL moved, added and metadata changed always (a kind
 * with nothing is faint and cannot be chosen), and the other kinds only when there is one.
 * @param counts - How many changes of each kind
 * @example
 * ```ts
 * tabsOf({ deleted: 0, movedUrl: 2, added: 0, meta: 1, movedFile: 0, virtualized: 0, materialized: 0 });
 * // deleted (disabled), movedUrl 2, added (disabled), meta 1
 * ```
 */
export function tabsOf(counts: Readonly<Record<SyncKind, number>>): SyncTab[] {
	return [...ALWAYS, ...WHEN_ANY.filter((kind) => counts[kind] > 0)].map((kind) => ({
		kind,
		count: counts[kind],
		disabled: counts[kind] === 0,
	}));
}

/**
 * The tab to show first: the first that has a change.
 * @param tabs - The tabs
 * @returns The kind, or `null` when there is no change at all
 */
export function firstTab(tabs: readonly SyncTab[]): SyncKind | null {
	return tabs.find((tab) => !tab.disabled)?.kind ?? null;
}

/** The log the screen holds. */
export interface HeldLog {
	readonly lines: readonly SyncLogLine[];
	/** Ask the server for the log from here. */
	readonly next: number;
	/** How many lines were dropped from the start of the log (the server's count). */
	readonly dropped: number;
}

/** The most lines the screen holds; the same as the server keeps. */
export const MAX_HELD_LINES = 1000;

/**
 * Takes the lines an answer brought into the log held. The answer carries the lines from
 * the place that was asked for on; a line the server had already dropped is not there.
 * @param held - The log held
 * @param state - The answer
 */
export function mergeLog(
	held: HeldLog,
	state: Pick<SyncState, 'log' | 'next' | 'dropped'>,
): HeldLog {
	if (state.next <= held.next) {
		// An answer that is not newer (asked twice, or out of order) has nothing the log does not hold.
		return held;
	}
	const lines = [...held.lines, ...state.log];
	return {
		lines:
			lines.length > MAX_HELD_LINES ? lines.slice(lines.length - MAX_HELD_LINES) : lines,
		next: state.next,
		dropped: state.dropped,
	};
}

/** The empty log, before the first answer. */
export const NO_LOG: HeldLog = { lines: [], next: 0, dropped: 0 };

/**
 * How many lines are not shown: the server's count of dropped lines plus the lines the screen
 * dropped since it was handed more than it holds, so that the message is true whoever dropped.
 * @param held - The log held
 */
export function hiddenLines(held: HeldLog): number {
	return held.next - held.lines.length;
}
