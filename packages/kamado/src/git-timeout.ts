/** The longest a timer of Node can be; it makes 1 ms of anything longer. */
const LONGEST_MS = 2_147_483_647;

/**
 * How long a call of `git` may take. A machine under load can hold any process back for longer
 * than a person would wait for an answer. What the callers do then (show nothing, say that git
 * did not answer) is right for the person, but to a test that expects the answer it looks like
 * broken code: so `vitest.config.ts` sets `KAMADO_GIT_TIMEOUT_MS`, which takes the place of every
 * limit, also in the processes that a test starts. It is there for the development of kamado and
 * is not a setting for its users.
 * @param ms - The limit of the call, in milliseconds
 * @returns `ms`, or what `KAMADO_GIT_TIMEOUT_MS` says when all of it is a whole number above 0 (at
 * most what a timer can be)
 * @example
 * ```ts
 * execFile('git', ['rev-parse', 'HEAD'], { cwd, timeout: gitTimeout(2000) }, done);
 * ```
 */
export function gitTimeout(ms: number): number {
	const given = Number(process.env['KAMADO_GIT_TIMEOUT_MS'] ?? '');
	return Number.isInteger(given) && given > 0 ? Math.min(given, LONGEST_MS) : ms;
}
