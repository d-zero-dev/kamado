import { expect, test, vi } from 'vitest';

vi.mock('../native.js', () => ({ native: () => ({}) }));

vi.mock('../data-files.js', () => ({
	readDataPlan: () => ({}),
	DataFiles: class {
		readonly warn: (line: string) => void;

		constructor(_plan: unknown, options: { warn: (line: string) => void }) {
			this.warn = options.warn;
		}

		// The server is not the point: the warning of the start is, and then it stops.
		start() {
			const escape = String.fromCodePoint(27);
			this.warn(`data posts: failed: ${escape}[2J\n    at fetch (posts.ts:1:1)`);
			return Promise.reject(new Error('stop'));
		}
	},
}));

const { start } = await import('./start.js');

// A warning quotes errors of the site's scripts, so what it quotes must not drive the
// terminal, and the lines of a stack stay lines.
test('spells out the control characters of each line of a warning', async () => {
	let output = '';
	await expect(
		start('/site/kamado.config.jsonc', {
			write: (text) => {
				output += text;
			},
		}),
	).rejects.toThrow('stop');

	expect(output).toContain(
		'warning: data posts: failed: \\x1B[2J\n    at fetch (posts.ts:1:1)',
	);
});
