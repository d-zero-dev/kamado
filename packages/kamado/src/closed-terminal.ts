/**
 * What `kamado sync` and `kamado ui` do about a terminal that is closed under them (SIGHUP). Both
 * still write after it: the words of a cancel, a warning of the editor as it is let go. Those
 * writes fail, and a failed write of a stream without a listener ends the process. So does the
 * question of `kamado sync`, which cannot take such a terminal out of raw mode.
 */

/**
 * How long a write that failed with EPIPE waits before it is judged: Ctrl-C and a closed terminal
 * reach the program the output is piped to and kamado at once, so the write can fail while the
 * signal is still waiting to be handled.
 */
const SIGNAL_WAIT_MS = 100;

/** The part of a stream of the process that is used. */
export interface TerminalStream {
	on(event: 'error', listener: (error: NodeJS.ErrnoException) => void): unknown;
}

/**
 * Keeps what fails because nobody is there any more from ending the command before its own exit
 * code. A write to a terminal that was closed fails with EIO, and taking that terminal out of raw
 * mode fails too (ENOENT on macOS), whatever it says. A write to a program that the output was
 * piped to (`| tee log`) fails with EPIPE, because that program went with the terminal or was
 * ended by the same Ctrl-C. An EPIPE with no signal a moment later is a failure as it always is,
 * and is thrown then. Any other failure of a stream is thrown at once.
 *
 * Call it at the start of the command with `process.stdout` and `process.stderr`: naming them
 * makes them, and making one for a terminal that is already gone never returns (seen with
 * Node 26 on macOS, where opening the terminal blocks).
 * @param streams - The streams the command writes to, or the `readline` interface of a question
 * @param stopping - Whether the command is stopping because a signal asked it to
 * @example
 * ```ts
 * ignoreClosedTerminal([process.stdout, process.stderr], () => stopping);
 * ```
 */
export function ignoreClosedTerminal(
	streams: readonly TerminalStream[],
	stopping: () => boolean,
): void {
	for (const stream of streams) {
		stream.on('error', (error) => {
			if (error.code === 'EIO' || error.syscall === 'setRawMode') {
				return;
			}
			if (error.code !== 'EPIPE') {
				throw error;
			}
			setTimeout(() => {
				// Signals are read before this phase of the loop, also when the loop was held up
				// for longer than the timer.
				setImmediate(() => {
					if (!stopping()) {
						throw error;
					}
				});
			}, SIGNAL_WAIT_MS);
		});
	}
}
