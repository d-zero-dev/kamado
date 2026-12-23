import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { oxlintReports, stdoutOf } from './lint-report.test-util.js';

const ROOT = path.resolve(import.meta.dirname, '..');

// The click is on the line of `CLICK_LINE`; the other events are on the lines after it.
// `command` and `commandfor` come from a spread, as in the screen: React does not know them as props.
const SOURCE = `const command = { command: 'show-modal', commandfor: 'dialog' };
document.addEventListener('click', () => {});

export function Screen() {
	return (
		<div>
			<button type="button" {...command} onClick={() => {}}>
				Open
			</button>
			<input aria-label="name" onChange={() => {}} onKeyDown={() => {}} />
			<span
				onPointerDown={() => {}}
				onPointerMove={() => {}}
				onPointerUp={() => {}}
				onPointerCancel={() => {}}
				onDoubleClick={() => {}}
			/>
		</div>
	);
}
`;
const LISTENER_LINE = 2;
const CLICK_LINE = 7;

interface MarkuplintReport {
	readonly name: string;
	readonly line: number;
}

describe('the click of a button is a command, and the other events are allowed', () => {
	let dir: string;
	let file: string;

	beforeAll(async () => {
		// Outside the repository: a file that stays here (the run was killed) would fail `yarn lint`.
		dir = await mkdtemp(path.join(tmpdir(), 'kamado-lint-click-event-'));
		file = path.join(dir, 'screen.tsx');
		await writeFile(file, SOURCE);
	});

	afterAll(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	test('oxlint reports `onClick` and a click listener, and nothing of the other events', async () => {
		expect(await oxlintReports(file)).toStrictEqual([
			['@d-zero(no-click-event)', LISTENER_LINE],
			['@d-zero(no-click-event)', CLICK_LINE],
		]);
	});

	test('markuplint reports `onClick` and nothing of the other events', async () => {
		const out = await stdoutOf('markuplint', [
			'-c',
			path.join(ROOT, '.markuplintrc.json'),
			'--format',
			'JSON',
			file,
		]);
		const reports = JSON.parse(out) as MarkuplintReport[];
		expect(reports.map((r) => [r.name, r.line])).toStrictEqual([
			['security/no-event-handler-attr', CLICK_LINE],
		]);
	});
});
