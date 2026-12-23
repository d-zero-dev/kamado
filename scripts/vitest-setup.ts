/**
 * @file What every spec file starts with (`setupFiles` of `vitest.config.ts`).
 *
 * `git` sets these variables for its hooks, and they name the repository it was called in: a spec
 * that makes a repository in a temporary directory would then write to that one. They are taken
 * away here and not in the specs, so that none can forget them.
 */

// The variables that hold for one repository, as `git rev-parse --local-env-vars` lists them.
const NAMES = [
	'GIT_ALTERNATE_OBJECT_DIRECTORIES',
	'GIT_COMMON_DIR',
	'GIT_CONFIG',
	'GIT_CONFIG_COUNT',
	'GIT_CONFIG_PARAMETERS',
	'GIT_DIR',
	'GIT_GRAFT_FILE',
	'GIT_IMPLICIT_WORK_TREE',
	'GIT_INDEX_FILE',
	'GIT_NO_REPLACE_OBJECTS',
	'GIT_OBJECT_DIRECTORY',
	'GIT_PREFIX',
	'GIT_REPLACE_REF_BASE',
	'GIT_SHALLOW_FILE',
	'GIT_WORK_TREE',
];

for (const name of NAMES) {
	delete process.env[name];
}
