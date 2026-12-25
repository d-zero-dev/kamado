/**
 * How the specs wait for something that happens later: a process that ends, a file that appears.
 */
import { vi } from 'vitest';

/**
 * `vi.waitFor` gives up after 1 s. A loaded machine takes longer than that: with the CPU and the
 * disk held back, an empty `node` took 14 s to start and end, and the specs wait for processes
 * that start others. The limit stays far below the one of a test (`vitest.config.ts`), so that the
 * failure comes soon and shows what the last assertion found. It looks every 10 ms, and not every
 * 50 ms as `vi.waitFor` does, so that a test acts soon after what it waited for.
 */
const OPTIONS = { timeout: 30_000, interval: 10 } as const;

/**
 * Calls `condition` until it returns without throwing (so an `expect` can be the condition), and
 * fails with what it threw last after 30 s. The specs wait with this and not with `vi.waitFor`,
 * `vi.waitUntil` or `expect.poll`, which give up after 1 s: lint reports those.
 * @param condition - Returns, or throws while what it waits for is not there; it may be async
 * @returns What it returned
 * @example
 * ```ts
 * await waitFor(() => expect(existsSync(mark)).toBe(true));
 * ```
 */
export function waitFor<T>(condition: () => T | Promise<T>): Promise<T> {
	// oxlint-disable-next-line no-restricted-properties -- the one place that sets the limit
	return vi.waitFor(condition, OPTIONS);
}
