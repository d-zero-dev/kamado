/**
 * Runs `cargo` with the toolchain that CI uses, which is written in the setup-rust action.
 * The default toolchain of a machine moves on by itself, and another version of rustfmt
 * rewrites files that a change did not touch. There is no rust-toolchain.toml on purpose
 * (docs/v3/development.md), so the version is given to `cargo` here.
 *
 * Usage: node scripts/cargo-ci.mjs <cargo arguments>
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ACTION = path.resolve(
	import.meta.dirname,
	'../.github/actions/setup-rust/action.yml',
);

/**
 * The version of the Rust toolchain of CI.
 *
 * @returns {string}
 * @example
 * ciToolchain(); // e.g. '1.2.3', the RUST_VERSION of the action
 */
export function ciToolchain() {
	const version = /RUST_VERSION: '(\d+\.\d+\.\d+)'/.exec(
		readFileSync(ACTION, 'utf8'),
	)?.[1];
	if (!version) {
		throw new Error(`no RUST_VERSION in ${ACTION}`);
	}
	return version;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const version = ciToolchain();
	const { status, error } = spawnSync(
		'cargo',
		[`+${version}`, ...process.argv.slice(2)],
		{
			stdio: 'inherit',
		},
	);
	if (error) {
		throw error;
	}
	if (status !== 0) {
		console.error(
			`cargo-ci: failed with Rust ${version}. If the toolchain or a component is missing: rustup toolchain install ${version} --component rustfmt --component clippy`,
		);
	}
	process.exitCode = status ?? 1;
}
