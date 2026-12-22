import type { BuildReport } from './build.js';

import { styleText } from 'node:util';

import { showControls } from './sync/terminal.js';

/**
 * Formats a build report for the terminal: one line per page and asset when
 * verbose, the warnings, then the totals by status (pages and assets counted
 * together).
 * @param report - The build report
 * @param verbose - Whether to list every page
 * @returns The text to print
 * @example
 * ```ts
 * console.log(summarize(report, false));
 * // Build completed in 0.42s (120 built, 3 cached)
 * ```
 */
export function summarize(report: BuildReport, verbose: boolean): string {
	const counts = new Map<string, number>();
	for (const { status } of [...report.pages, ...report.assets]) {
		counts.set(status, (counts.get(status) ?? 0) + 1);
	}
	const parts = [...counts.entries()].map(([status, n]) => `${n} ${status}`);
	const lines: string[] = [];
	if (verbose) {
		for (const line of report.data ?? []) {
			lines.push(`  ${styleText('dim', line)}`);
		}
		const reasons = new Map(report.reasons);
		for (const page of report.pages) {
			const why = reasons.get(page.url);
			lines.push(
				`  ${styleText('dim', page.status.padEnd(9))} ${page.url}` +
					(why === undefined ? '' : styleText('dim', ` (${why})`)),
			);
		}
		for (const asset of report.assets) {
			lines.push(`  ${styleText('dim', asset.status.padEnd(9))} ${asset.outputPath}`);
		}
	}
	for (const warning of report.warnings) {
		// It quotes names and text of the site's files, which must not drive the terminal.
		lines.push(styleText('yellow', `warning: ${showControls(warning)}`));
	}
	lines.push(
		styleText('green', `Build completed in ${(report.elapsedMs / 1000).toFixed(2)}s`) +
			` (${parts.join(', ')})`,
	);
	return lines.join('\n');
}
