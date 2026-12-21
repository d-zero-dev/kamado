import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

import {
	generate,
	rangesOf,
	readSources,
	renderTable,
} from './generate-js-identifier-table.mjs';
import { committedVersion, importGenerator } from './generated-file.test-util.js';

const root = path.resolve(import.meta.dirname, '..');
const committed = path.join(root, 'crates', 'kd_js', 'src', 'id_table.rs');

describe('generate-js-identifier-table', () => {
	test('id_table.rs is what the generator writes for the running Node, apart from the versions in the header', () => {
		const text = readFileSync(committed, 'utf8');
		const unicode = committedVersion(text, /^\/\/ Source: Unicode (\S+) /mu);
		const node = committedVersion(text, /regular expressions of Node (\S+)\)\.$/mu);
		// If this fails after Node was upgraded: node scripts/generate-js-identifier-table.mjs
		expect(renderTable({ ...readSources(), unicode, node })).toBe(text);
	});

	test('the table says which Unicode version it was made from', () => {
		expect(
			renderTable({ ...readSources(), unicode: '99.0', node: '99.1.2' }).split('\n')[1],
		).toBe(
			'// Source: Unicode 99.0 (ID_Start and ID_Continue, read from the regular expressions of Node 99.1.2).',
		);
	});

	test('the ranges of a property are the runs of code points above ASCII that have it', () => {
		expect(rangesOf(/[\u0100-\u0102\u0105]/u)).toEqual([
			[0x1_00, 0x1_02],
			[0x1_05, 0x1_05],
		]);
	});

	test('ID_Start is inside ID_Continue, and neither has a character of ASCII', () => {
		const { start, part } = readSources();
		expect(start[0]![0]).toBeGreaterThanOrEqual(0x80);
		expect(part[0]![0]).toBeGreaterThanOrEqual(0x80);
		const inPart = (code: number) =>
			part.some(([from, to]) => from <= code && code <= to);
		for (const [from, to] of start) {
			for (let code = from; code <= to; code++) {
				if (!inPart(code)) {
					throw new Error(`U+${code.toString(16)} has ID_Start and not ID_Continue`);
				}
			}
		}
	});

	test('running the generator writes the table to its file and reports it', () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'kamado-id-table-'));
		try {
			const output = path.join(dir, 'id_table.rs');
			const report = generate(output);
			expect(readFileSync(output, 'utf8')).toBe(renderTable(readSources()));
			expect(report).toContain(`: Unicode ${readSources().unicode}, `);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('importing the generator writes nothing', () => {
		expect(
			importGenerator(path.join(root, 'scripts', 'generate-js-identifier-table.mjs'), [
				committed,
			]),
		).toEqual({ status: 0, stdout: '', changed: [] });
	});
});
