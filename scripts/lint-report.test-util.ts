/**
 * @file Helpers for the specs that run the linters of this repository on a file of their own.
 */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const ROOT = path.resolve(import.meta.dirname, '..');

interface OxlintReport {
	readonly diagnostics: readonly {
		readonly code: string;
		readonly labels: readonly { readonly span: { readonly line: number } }[];
	}[];
}

/**
 * Runs a binary of `node_modules/.bin` that exits with 1 when it reports.
 * @param bin - The name of the binary
 * @param args - Its arguments
 * @returns What it printed on stdout
 * @example
 * ```ts
 * const out = await stdoutOf('markuplint', ['--format', 'JSON', file]);
 * ```
 */
export async function stdoutOf(bin: string, args: readonly string[]): Promise<string> {
	try {
		const file = path.join(ROOT, 'node_modules', '.bin', bin);
		const { stdout } = await run(file, args, { cwd: ROOT });
		return stdout;
	} catch (error) {
		// A report is an exit with a code, and the report is what was printed.
		if (error instanceof Error && 'stdout' in error && typeof error.stdout === 'string') {
			return error.stdout;
		}
		throw error;
	}
}

/**
 * What oxlint reports of a file, with the config of this repository.
 * @param file - The file
 * @returns The rule (as oxlint names it) and the line of each report
 * @example
 * ```ts
 * await oxlintReports(file); // [['eslint(no-var)', 3]]
 * ```
 */
export async function oxlintReports(
	file: string,
): Promise<(readonly [rule: string, line: number | undefined])[]> {
	const config = path.join(ROOT, 'oxlint.config.mts');
	const out = await stdoutOf('oxlint', ['-c', config, '-f', 'json', file]);
	const { diagnostics } = JSON.parse(out) as OxlintReport;
	return diagnostics.map((d) => [d.code, d.labels[0]?.span.line] as const);
}
