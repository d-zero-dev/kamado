import path from 'node:path';

import { expect, test, vi } from 'vitest';
import { resolveConfig } from 'vitest/node';

const ROOT = path.resolve(import.meta.dirname, '..');

test('a test and a hook get 10 minutes however vitest is started, not only with `yarn test`', async () => {
	const { test: config } = await resolveConfig({ root: ROOT });

	expect(config).toMatchObject({ testTimeout: 600_000, hookTimeout: 600_000 });
});

test('the product waits for `git` as long as a test may take', async () => {
	const { test: config } = await resolveConfig({ root: ROOT });

	expect(config.env).toMatchObject({ KAMADO_GIT_TIMEOUT_MS: '600000' });
});

test('the repository `git` runs the tests in is not the one a test writes to', async () => {
	const { test: config } = await resolveConfig({ root: ROOT });
	expect(config.setupFiles).toStrictEqual([
		path.join(ROOT, 'scripts', 'vitest-setup.ts'),
	]);

	// What `git` sets for a hook.
	vi.stubEnv('GIT_DIR', '/repository/.git');
	vi.stubEnv('GIT_INDEX_FILE', '/repository/.git/index');
	vi.resetModules();
	await import('./vitest-setup.js');

	expect(process.env).not.toHaveProperty('GIT_DIR');
	expect(process.env).not.toHaveProperty('GIT_INDEX_FILE');
	vi.unstubAllEnvs();
});
