import { expect, onTestFinished, test, vi } from 'vitest';

import { waitFor } from './wait-for.test-util.js';

test('waits for what takes longer than the 1 s that `vi.waitFor` gives up after', async () => {
	const holdsFrom = Date.now() + 1500;

	await waitFor(() => expect(Date.now()).toBeGreaterThanOrEqual(holdsFrom));
});

test('gives back what the condition returns, and awaits a promise it returns', async () => {
	let calls = 0;

	const value = await waitFor(async () => {
		calls += 1;
		expect(calls).toBe(3);
		return 'there';
	});

	expect(value).toBe('there');
});

test('gives up after 30 s, and says what the condition found', async () => {
	const spy = vi.spyOn(vi, 'waitFor').mockRejectedValueOnce(new Error('not there'));
	onTestFinished(() => spy.mockRestore());
	const condition = () => {};

	await expect(waitFor(condition)).rejects.toThrow('not there');

	expect(spy).toHaveBeenCalledExactlyOnceWith(condition, {
		timeout: 30_000,
		interval: 10,
	});
});
