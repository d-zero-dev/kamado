import os from 'node:os';
import path from 'node:path';

import { defineConfig } from 'vitest/config';

/**
 * One limit for every test and hook, and none of their own (lint reports those): it ends what hangs,
 * and does not judge what is slow. On a loaded machine any test can stand still, not only a heavy
 * one: with the CPU and the disk held back, one that takes 0.2 s took 207 s.
 */
const LIMIT_MS = 600_000;

export default defineConfig({
	test: {
		// Here and not on the command line, so that they hold however `vitest` is started.
		testTimeout: LIMIT_MS,
		hookTimeout: LIMIT_MS,
		setupFiles: ['scripts/vitest-setup.ts'],
		env: {
			// The product stops waiting for `git` after 2 s or more, which a loaded machine exceeds:
			// a test that expects an answer of `git` waits for it as long as it may take itself.
			KAMADO_GIT_TIMEOUT_MS: String(LIMIT_MS),
			// A test that starts `kamado ui` without naming a settings file must not read, and
			// must not put aside, the real `~/.config/kamado/ui-settings.json` of whoever runs it.
			// Naming the file in each test is not enough: one that forgets would damage a real file.
			//
			// One fixed place: the file is made only by a test that saves, and a directory that
			// changed per run would pile up in the temporary directory. Every worker shares it, so
			// a test that needs its own state names its own file (the lock keeps the shared one whole).
			KAMADO_UI_SETTINGS: path.join(
				os.tmpdir(),
				'kamado-vitest-ui-settings',
				'ui-settings.json',
			),
		},
	},
});
