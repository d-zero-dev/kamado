import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { ignoreClosedTerminal } from './closed-terminal.js';

/**
 * The error a stream emits when a write fails.
 * @param code - The code of the failure
 */
const writeError = (code: string): NodeJS.ErrnoException =>
	Object.assign(new Error(`write ${code}`), { code });

/**
 * A stream that was given to `ignoreClosedTerminal`.
 * @param stopping - Whether the command is stopping
 */
function watched(stopping: boolean): EventEmitter {
	const stream = new EventEmitter();
	ignoreClosedTerminal([stream], () => stopping);
	return stream;
}

describe('ignoreClosedTerminal', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	test('lets a write to a closed terminal (EIO) go, on every stream it is given', () => {
		const streams = [new EventEmitter(), new EventEmitter()];
		ignoreClosedTerminal(streams, () => false);
		for (const stream of streams) {
			expect(() => stream.emit('error', writeError('EIO'))).not.toThrow();
		}
		expect(vi.getTimerCount()).toBe(0);
	});

	test('lets a write to a reader that went with the terminal (EPIPE) go once the command is stopping', () => {
		watched(true).emit('error', writeError('EPIPE'));
		expect(() => vi.runAllTimers()).not.toThrow();
	});

	test('lets an EPIPE go when the signal that stops the command is handled just after it', () => {
		let stopping = false;
		const stream = new EventEmitter();
		ignoreClosedTerminal([stream], () => stopping);
		stream.emit('error', writeError('EPIPE'));
		stopping = true;
		expect(() => vi.runAllTimers()).not.toThrow();
	});

	test('throws a write to a reader that went away while the command runs (EPIPE), a moment later', () => {
		const error = writeError('EPIPE');
		watched(false).emit('error', error);
		expect(() => vi.runAllTimers()).toThrow(error);
	});

	test('lets the failure to take a terminal that is gone out of raw mode go, whatever its code', () => {
		const error = Object.assign(new Error('setRawMode ENOENT'), {
			code: 'ENOENT',
			syscall: 'setRawMode',
		});
		expect(() => watched(false).emit('error', error)).not.toThrow();
	});

	test('throws what else goes wrong at once, also while stopping', () => {
		const error = writeError('ENOSPC');
		expect(() => watched(true).emit('error', error)).toThrow(error);
	});
});
