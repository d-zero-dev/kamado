/**
 * Runs the script of the `ci-ok` job, the required check of dev, the way GitHub does
 * (`bash -e`), with a `gh` that answers from fixtures and the real `jq`, so both `bash`
 * and `jq` must be on the PATH.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');

/** The jobs of `needs`, as `toJSON(needs)` gives them: the script reads their names only. */
const NEEDS = JSON.stringify({ test: {}, 'commit-check': {} });

/** Answers `gh api --paginate <jobs of the run> --jq <filter>`, one filtered page at a time. */
const FAKE_GH = `#!/bin/sh
[ "$1 $2 $3 $4" = "api --paginate repos/owner/repo/actions/runs/1/jobs --jq" ] || exit 64
if [ -n "$FAKE_GH_ERROR" ]; then
	echo "$FAKE_GH_ERROR" >&2
	exit 1
fi
for page in "$FAKE_GH_PAGES"/*.json; do
	jq -c "$5" "$page" || exit 1
done
`;

interface Job {
	name: string;
	conclusion: string | null;
}

interface Run {
	/** The jobs of the run, split into the pages the API returns. */
	pages: Job[][];
	/** The event that started the run. */
	event?: 'pull_request' | 'merge_group' | 'push';
	/** Whether a result in `needs` is `failure` or `cancelled`. */
	needsFailed?: boolean;
	/** The message `gh` fails with. */
	apiError?: string;
}

const workflow = () =>
	readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');

/** The lines of a job of test.yml. */
function jobOf(id: string) {
	return (
		workflow()
			.split(new RegExp(`^ {2}${id}:[ \\t]*(?:#.*)?$`, 'm'))[1]
			?.split(/^ {2}\S/m)[0] ?? ''
	);
}

/** The lines of the `run: |` block of the `ci-ok` job. */
function ciOkScript() {
	const lines = jobOf('ci-ok').split('\n');
	const start = lines.findIndex((line) => line.trim() === 'run: |');
	if (start === -1) {
		throw new Error('The ci-ok job has no `run: |` block');
	}
	const indent = lines[start + 1]!.search(/\S/);
	const body: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (line.trim() !== '' && line.search(/\S/) < indent) {
			break;
		}
		body.push(line.slice(indent));
	}
	return body.join('\n');
}

let temporary: string;
beforeAll(() => {
	temporary = mkdtempSync(path.join(tmpdir(), 'kamado-ci-ok-'));
	writeFileSync(path.join(temporary, 'gh'), FAKE_GH, { mode: 0o755 });
});
afterAll(() => rmSync(temporary, { recursive: true, force: true }));

function runCiOk({
	pages,
	event = 'pull_request',
	needsFailed = false,
	apiError = '',
}: Run) {
	const directory = mkdtempSync(path.join(temporary, 'pages-'));
	for (const [index, jobs] of pages.entries()) {
		writeFileSync(path.join(directory, `${index}.json`), JSON.stringify({ jobs }));
	}
	// --norc: bash takes a socket on stdin, which a pipe of spawnSync is, for a remote shell
	// and reads ~/.bashrc. The one of a macOS runner writes to stderr. GitHub's does not
	// read it.
	return spawnSync('bash', ['--norc', '-e', '-c', ciOkScript()], {
		encoding: 'utf8',
		env: {
			PATH: `${temporary}${path.delimiter}${process.env.PATH}`,
			GH_TOKEN: 'token',
			GITHUB_EVENT_NAME: event,
			GITHUB_REPOSITORY: 'owner/repo',
			GITHUB_RUN_ID: '1',
			NEEDS,
			NEEDS_FAILED: String(needsFailed),
			FAKE_GH_PAGES: directory,
			FAKE_GH_ERROR: apiError,
		},
	});
}

const success: Job[] = [
	{ name: 'test', conclusion: 'success' },
	{ name: 'commit-check', conclusion: 'success' },
];

describe('ci-ok', () => {
	test('passes when every job in needs succeeded, though other jobs have not finished', () => {
		const result = runCiOk({
			pages: [
				[
					...success,
					{ name: 'lines-check', conclusion: null },
					{ name: 'ci-ok', conclusion: null },
				],
			],
		});

		expect([result.status, result.stdout, result.stderr]).toEqual([0, '', '']);
	});

	test.each(['merge_group', 'push'] as const)(
		'passes when commit-check was skipped on %s',
		(event) => {
			const result = runCiOk({
				event,
				pages: [
					[
						{ name: 'test', conclusion: 'success' },
						{ name: 'commit-check', conclusion: 'skipped' },
					],
				],
			});

			expect([result.status, result.stdout, result.stderr]).toEqual([0, '', '']);
		},
	);

	test('fails when commit-check was skipped on a pull request, where it runs', () => {
		const result = runCiOk({
			event: 'pull_request',
			pages: [
				[
					{ name: 'test', conclusion: 'success' },
					{ name: 'commit-check', conclusion: 'skipped' },
				],
			],
		});

		expect([result.status, result.stdout]).toEqual([1, 'commit-check: skipped\n']);
	});

	test('fails when test was skipped, which only commit-check may be', () => {
		const result = runCiOk({
			pages: [
				[
					{ name: 'test', conclusion: 'skipped' },
					{ name: 'commit-check', conclusion: 'success' },
				],
			],
		});

		expect([result.status, result.stdout]).toEqual([1, 'test: skipped\n']);
	});

	test('reads every page of the jobs', () => {
		const result = runCiOk({ pages: success.map((job) => [job]) });

		expect([result.status, result.stdout, result.stderr]).toEqual([0, '', '']);
	});

	test('fails when a job was cancelled without needs reporting it', () => {
		const result = runCiOk({
			event: 'merge_group',
			pages: [
				[
					{ name: 'test', conclusion: 'cancelled' },
					{ name: 'commit-check', conclusion: 'skipped' },
				],
			],
		});

		expect([result.status, result.stdout]).toEqual([1, 'test: cancelled\n']);
	});

	test('fails when a job in needs is not among the jobs of the run', () => {
		const result = runCiOk({
			pages: [[{ name: 'commit-check', conclusion: 'success' }]],
		});

		expect([result.status, result.stdout]).toEqual([1, 'test: null\n']);
	});

	test('fails when a job in needs has no conclusion yet', () => {
		const result = runCiOk({
			pages: [
				[
					{ name: 'test', conclusion: null },
					{ name: 'commit-check', conclusion: 'success' },
				],
			],
		});

		expect([result.status, result.stdout]).toEqual([1, 'test: null\n']);
	});

	test.each([
		['cancelled', 'commit-check: cancelled\n'],
		['failure', 'commit-check: failure\n'],
		[null, 'commit-check: null\n'],
	])('fails when commit-check ended as %s', (conclusion, stdout) => {
		const result = runCiOk({
			pages: [
				[
					{ name: 'test', conclusion: 'success' },
					{ name: 'commit-check', conclusion },
				],
			],
		});

		expect([result.status, result.stdout]).toEqual([1, stdout]);
	});

	test('fails when commit-check is not among the jobs of the run', () => {
		const result = runCiOk({ pages: [[{ name: 'test', conclusion: 'success' }]] });

		expect([result.status, result.stdout]).toEqual([1, 'commit-check: null\n']);
	});

	test('fails when another job of the same name succeeded', () => {
		const result = runCiOk({
			pages: [
				[
					{ name: 'test', conclusion: 'cancelled' },
					{ name: 'test', conclusion: 'success' },
					{ name: 'commit-check', conclusion: 'success' },
				],
			],
		});

		expect([result.status, result.stdout]).toEqual([1, 'test: cancelled\n']);
	});

	test('names the job that needs reports as failed', () => {
		const result = runCiOk({
			pages: [
				[
					{ name: 'test', conclusion: 'failure' },
					{ name: 'commit-check', conclusion: 'success' },
				],
			],
			needsFailed: true,
		});

		expect([result.status, result.stdout]).toEqual([1, 'test: failure\n']);
	});

	test('fails when needs reports a failure', () => {
		const result = runCiOk({ pages: [success], needsFailed: true });

		expect([result.status, result.stdout, result.stderr]).toEqual([1, '', '']);
	});

	test('fails when the jobs of the run cannot be read', () => {
		const result = runCiOk({ pages: [success], apiError: 'HTTP 503' });

		expect([result.status, result.stderr]).toEqual([1, 'HTTP 503\n']);
	});
});

describe('the definition of ci-ok', () => {
	test('runs however its needs ended, with their results and the permission to read the jobs', () => {
		const job = jobOf('ci-ok');

		expect(job).toMatch(/^ {4}if: always\(\)$/m);
		expect(job).toMatch(/^ {4}permissions:\n {6}actions: read$/m);
		expect(job).toMatch(/^ {10}GH_TOKEN: \$\{\{ github\.token \}\}$/m);
		expect(job).toMatch(/^ {10}NEEDS: \$\{\{ toJSON\(needs\) \}\}$/m);
		expect(job).toContain(
			"NEEDS_FAILED: ${{ contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled') }}",
		);
	});

	const needsOfCiOk = () =>
		/^ {4}needs: \[(.*)\]$/m.exec(jobOf('ci-ok'))?.[1]?.split(', ') ?? [];

	test('needs every other job, but lines-check, which is a required check itself', () => {
		const jobs = [
			...workflow()
				.split(/^jobs:$/m)[1]!
				.matchAll(/^ {2}([\w-]+):[ \t]*(?:#.*)?$/gm),
		]
			.map((match) => match[1]!)
			.filter((id) => id !== 'ci-ok' && id !== 'lines-check');

		expect(jobs).toEqual(expect.arrayContaining(['test', 'commit-check']));
		expect(needsOfCiOk().toSorted()).toEqual(jobs.toSorted());
	});

	test('needs only jobs that the API lists by their id', () => {
		expect(needsOfCiOk()).not.toEqual([]);
		for (const id of needsOfCiOk()) {
			expect(jobOf(id)).toMatch(/^ {4}runs-on:/m);
			// `name:`, a matrix and `uses:` give the job another name in the API than its id.
			expect(jobOf(id)).not.toMatch(/^ {4}(?:name|strategy|uses):/m);
		}
	});
});
