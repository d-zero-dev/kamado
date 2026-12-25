/**
 * Runs the whole pipeline through the built addon, with the JavaScript layer in front of
 * it: config → core (`prepare`) → worker threads that render the JSX pages → `feed` →
 * `finish` → files, and the dev server (`serveOpen`, `serveRequest`, ...) answering
 * requests. The unit tests of the Node package mock the addon and the ones of the core
 * have no renderer, so this is the one place where the two halves are shown to agree on
 * their JSON.
 *
 * Run: `cargo build --release -p kd_napi`, `yarn build`, then
 * `node --test crates/kd_napi/check/pipeline.check.mjs`. Not named `*.test.*` on purpose
 * so that vitest does not pick it up: it needs the native build.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const dist = path.resolve(
	import.meta.dirname,
	'..',
	'..',
	'..',
	'packages',
	'kamado',
	'dist',
);
const { build } = await import(pathToFileURL(path.join(dist, 'build.js')).href);
const { pages } = await import(pathToFileURL(path.join(dist, 'pages.js')).href);
const { native } = await import(pathToFileURL(path.join(dist, 'native.js')).href);

/**
 * A small site: a TSX page that uses a layout, a TSX page without one, an HTML page, and a
 * script. `many` more pages (30 are enough to leave the inline path of the renderer).
 * @param {number} many how many more pages
 * @param {string} host `devServer.host`
 * @returns {string} the path of the config file
 */
function makeSite(many = 30, host = '127.0.0.1') {
	const site = mkdtempSync(path.join(tmpdir(), 'kd-pipeline-'));
	mkdirSync(path.join(site, 'src', '_layouts'), { recursive: true });
	mkdirSync(path.join(site, 'src', 'many'), { recursive: true });
	writeFileSync(
		path.join(site, 'kamado.config.jsonc'),
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			build: { cacheDir: '.cache' },
			pages: { layouts: { dir: 'src/_layouts' }, ignore: ['_layouts/**', '_parts/**'] },
			html: { doctype: false, format: false, minify: false },
			// A port of the dynamic range, so that two runs side by side rarely meet.
			devServer: { host, port: 49_152 + (process.pid % 16_000) },
		}),
	);
	writeFileSync(
		path.join(site, 'src', '_layouts', 'default.tsx'),
		'export default ({ content, meta }) => (\n' +
			'\t<html lang="en"><head><title>{meta.title}</title></head><body>{content}</body></html>\n' +
			');\n',
	);
	writeFileSync(
		path.join(site, 'src', 'index.tsx'),
		"export const meta = { title: 'Home', layout: 'default' };\n" +
			'export default ({ meta }) => <main><h1>{meta.title} &amp; more</h1></main>;\n',
	);
	writeFileSync(
		path.join(site, 'src', 'plain.tsx'),
		'export default ({ page }) => <p>{page.url}</p>;\n',
	);
	writeFileSync(
		path.join(site, 'src', 'static.html'),
		'---\ntitle: Static\nlayout: default\n---\n<p>a &amp; b</p>\n',
	);
	for (let i = 0; i < many; i++) {
		writeFileSync(
			path.join(site, 'src', 'many', `p${i}.tsx`),
			`export default () => <i>n${i}</i>;\n`,
		);
	}
	return path.join(site, 'kamado.config.jsonc');
}

const read = (config, file) =>
	readFileSync(path.join(path.dirname(config), 'out', file), 'utf8');

test('build renders TSX pages in workers, wraps them in the layout and writes the files', async () => {
	const config = makeSite();

	const report = await build(config, {});

	assert.equal(report.pages.length, 33);
	assert.ok(report.pages.every((p) => p.status === 'built'));
	assert.equal(
		read(config, 'index.html'),
		'<html lang="en"><head><title>Home</title></head><body><main><h1>Home &amp; more</h1></main></body></html>',
	);
	assert.equal(read(config, 'plain.html'), '<p>/plain.html</p>');
	// The body of an HTML page is the content of its layout: it is not escaped twice.
	assert.equal(
		read(config, 'static.html'),
		'<html lang="en"><head><title>Static</title></head><body><p>a &amp; b</p>\n</body></html>',
	);
	assert.equal(read(config, 'many/p29.html'), '<i>n29</i>');
});

test('an @include that a TSX page writes with html() is read from its file at each build', async () => {
	// The form the Pug converter writes with `--include-comment` (MIGRATION §3.4).
	const site = mkdtempSync(path.join(tmpdir(), 'kd-pipeline-include-'));
	mkdirSync(path.join(site, 'src', '_parts'), { recursive: true });
	// The page imports `kamado/jsx`, as the converted pages of a project do.
	mkdirSync(path.join(site, 'node_modules'));
	symlinkSync(path.dirname(dist), path.join(site, 'node_modules', 'kamado'));
	const config = path.join(site, 'kamado.config.jsonc');
	writeFileSync(
		config,
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			build: { cacheDir: '.cache' },
			pages: { ignore: ['_parts/**'] },
			html: {
				doctype: false,
				format: false,
				minify: false,
				includes: [{ preset: 'includeComment', root: 'src/_parts' }],
			},
		}),
	);
	writeFileSync(path.join(site, 'src', '_parts', 'head.html'), '<p>first</p>');
	writeFileSync(
		path.join(site, 'src', 'index.tsx'),
		"import { html } from 'kamado/jsx';\n" +
			"export default () => <div>{html('<!-- @include(/head.html) -->')}</div>;\n",
	);

	await build(config, {});
	assert.equal(read(config, 'index.html'), '<div><p>first</p></div>');

	writeFileSync(path.join(site, 'src', '_parts', 'head.html'), '<p>second</p>');
	await build(config, {});
	assert.equal(read(config, 'index.html'), '<div><p>second</p></div>');
});

test('html.overrides can expand the @include of a TSX page from another root, or leave it with a warning', async () => {
	const site = mkdtempSync(path.join(tmpdir(), 'kd-pipeline-override-include-'));
	for (const dir of ['src/sub', 'src/none', 'inc', 'sub-inc', 'node_modules']) {
		mkdirSync(path.join(site, dir), { recursive: true });
	}
	symlinkSync(path.dirname(dist), path.join(site, 'node_modules', 'kamado'));
	const config = path.join(site, 'kamado.config.jsonc');
	writeFileSync(
		config,
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			build: { cacheDir: '.cache' },
			html: {
				doctype: false,
				format: false,
				minify: false,
				includes: [{ preset: 'includeComment', root: 'inc' }],
				overrides: [
					{
						pages: ['/sub/**'],
						includes: [{ preset: 'includeComment', root: 'sub-inc' }],
					},
					{ pages: ['/none/**'], includes: [] },
				],
			},
		}),
	);
	writeFileSync(path.join(site, 'inc', 'a.html'), '<p>main</p>');
	writeFileSync(path.join(site, 'sub-inc', 'a.html'), '<p>sub</p>');
	for (const page of ['index', 'sub/index', 'none/index']) {
		writeFileSync(
			path.join(site, 'src', `${page}.tsx`),
			"import { html } from 'kamado/jsx';\n" +
				"export default () => <div>{html('<!-- @include(/a.html) -->')}</div>;\n",
		);
	}
	const warned = (report) => report.warnings.filter((w) => w.includes('@include'));
	const expected = [
		`${path.join(site, 'src', 'none', 'index.tsx')}: <!-- @include(/a.html) --> was not expanded: html.includes has no includeComment for this page`,
	];

	const first = await build(config, { incremental: true });
	assert.equal(read(config, 'index.html'), '<div><p>main</p></div>');
	assert.equal(read(config, 'sub/index.html'), '<div><p>sub</p></div>');
	assert.equal(read(config, 'none/index.html'), '<div><!-- @include(/a.html) --></div>');
	assert.deepEqual(warned(first), expected);

	writeFileSync(path.join(site, 'sub-inc', 'a.html'), '<p>sub two</p>');
	const second = await build(config, { incremental: true });
	assert.deepEqual(
		second.pages.filter((p) => p.status === 'built').map((p) => p.url),
		['/sub/'],
	);
	assert.equal(read(config, 'sub/index.html'), '<div><p>sub two</p></div>');
	assert.deepEqual(warned(second), expected);
});

test('a second incremental build finds everything unchanged and a changed page alone is built', async () => {
	const config = makeSite();
	await build(config, { incremental: true });

	const again = await build(config, { incremental: true });
	assert.ok(
		again.pages.every((p) => p.status === 'cached'),
		JSON.stringify(again.pages),
	);

	writeFileSync(
		path.join(path.dirname(config), 'src', 'plain.tsx'),
		'export default () => <p>changed</p>;\n',
	);
	const third = await build(config, { incremental: true });
	assert.deepEqual(
		third.pages.filter((p) => p.status === 'built').map((p) => p.url),
		['/plain.html'],
	);
	assert.equal(read(config, 'plain.html'), '<p>changed</p>');
});

test('the dev server renders a page on request, refuses to leave the output and answers 404', async () => {
	const config = makeSite();
	const { start } = await import(pathToFileURL(path.join(dist, 'index.js')).href);
	const server = await start(config, { write: () => {} });
	try {
		const base = new URL(server.location).origin;

		const home = await fetch(`${base}/`);
		assert.equal(home.status, 200);
		assert.equal(
			await home.text(),
			'<html lang="en"><head><title>Home</title></head><body><main><h1>Home &amp; more</h1></main></body></html>',
		);
		const missing = await fetch(`${base}/missing.html`);
		assert.equal(missing.status, 404);
		// `fetch` keeps `..` out of the path it sends; the encoded form is what a client could send.
		const outside = await fetch(`${base}/..%2f..%2f` + 'kamado.config.jsonc');
		assert.ok([403, 404].includes(outside.status), String(outside.status));
	} finally {
		await server.close();
	}
});

/**
 * Sends an HTTP/1.0 request without `Host` and reads the status code.
 * @param {number} port the port
 * @param {string} address the address to connect to
 * @returns {Promise<number>} the status code
 */
function getWithoutHost(port, address = '127.0.0.1') {
	return new Promise((resolve, reject) => {
		let head = '';
		const socket = net.connect(port, address, () => {
			socket.write('GET / HTTP/1.0\r\n\r\n');
		});
		socket.setEncoding('utf8');
		socket.on('data', (chunk) => (head += chunk));
		socket.on('end', () => resolve(Number(head.split(' ')[1])));
		socket.on('error', reject);
	});
}

/**
 * Whether the machine has `address` (`::1` is missing where IPv6 is off).
 * @param {string} address an IP address
 * @returns {Promise<boolean>} whether it can be listened on
 */
function has(address) {
	const server = net.createServer();
	return new Promise((resolve) => {
		server.once('error', () => resolve(false));
		server.listen(0, address, () => server.close(() => resolve(true)));
	});
}

test('the dev server on localhost answers on both loopback addresses and without Host', async () => {
	const config = makeSite(0, 'localhost');
	const { start } = await import(pathToFileURL(path.join(dist, 'index.js')).href);
	const server = await start(config, { write: () => {} });
	try {
		const { port } = new URL(server.location);
		assert.equal(server.location, `http://localhost:${port}/`);
		const v4 = await fetch(`http://127.0.0.1:${port}/`);
		assert.equal(v4.status, 200);
		if (await has('::1')) {
			const v6 = await fetch(`http://[::1]:${port}/`);
			assert.equal(v6.status, 200);
		}
		// Taken to be sent to `devServer.host`, which the host check lets through.
		assert.equal(await getWithoutHost(Number(port)), 200);
	} finally {
		await server.close();
	}
});

test('the dev server on ::1 takes a request without Host to be sent to [::1]', async (t) => {
	if (!(await has('::1'))) {
		t.diagnostic('this machine has no ::1');
		return;
	}
	const config = makeSite(0, '::1');
	const { start } = await import(pathToFileURL(path.join(dist, 'index.js')).href);
	const server = await start(config, { write: () => {} });
	try {
		const { port } = new URL(server.location);
		assert.equal(await getWithoutHost(Number(port), '::1'), 200);
	} finally {
		await server.close();
	}
});

test('the dev server on localhost does not start when 127.0.0.1 holds the port', async () => {
	const config = makeSite(0, 'localhost');
	const { port } = JSON.parse(readFileSync(config, 'utf8')).devServer;
	const holder = net.createServer();
	await new Promise((resolve) => holder.listen(port, '127.0.0.1', resolve));
	try {
		const { start } = await import(pathToFileURL(path.join(dist, 'index.js')).href);
		await assert.rejects(
			start(config, { write: () => {} }),
			new RegExp(
				`^Error: port ${port} is already in use on 127\\.0\\.0\\.1 \\(devServer\\.port\\)$`,
			),
		);
	} finally {
		await new Promise((resolve) => holder.close(resolve));
	}
});

/**
 * An upstream that starts an event stream and never ends it, and a site that
 * proxies `/events` to it.
 * @returns {Promise<{ upstream: http.Server, config: string, port: number }>} the
 * upstream, the config file and `devServer.port`
 */
async function streamingSite() {
	const upstream = http.createServer((_, res) => {
		res.writeHead(200, { 'content-type': 'text/event-stream' });
		res.write('data: open\n\n');
	});
	await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
	const config = makeSite(0, 'localhost');
	const settings = JSON.parse(readFileSync(config, 'utf8'));
	settings.devServer.proxy = { '/events': `http://127.0.0.1:${upstream.address().port}` };
	writeFileSync(config, JSON.stringify(settings));
	return { upstream, config, port: settings.devServer.port };
}

/**
 * Opens `/events/` and resolves when the upstream has the request.
 * @param {http.Server} upstream the upstream of {@link streamingSite}
 * @param {number} port `devServer.port`
 */
async function openStream(upstream, port) {
	const streaming = new Promise((resolve) => upstream.once('request', resolve));
	http.get({ host: '127.0.0.1', port, path: '/events/' }).on('error', () => {});
	await streaming;
}

/**
 * Resolves with what `promise` resolves with, or `'still running'` after 5 s.
 * @param {Promise<unknown>} promise what to wait on
 * @returns {Promise<unknown>} the result
 */
async function within5s(promise) {
	let timer;
	const result = await Promise.race([
		promise,
		new Promise((resolve) => {
			timer = setTimeout(() => resolve('still running'), 5000);
		}),
	]);
	clearTimeout(timer);
	return result;
}

test('close() stops the dev server while a proxied response is still streaming', async () => {
	const { upstream, config, port } = await streamingSite();
	const { start } = await import(pathToFileURL(path.join(dist, 'index.js')).href);
	const server = await start(config, { write: () => {} });
	try {
		await openStream(upstream, port);
		assert.equal(await within5s(server.close().then(() => 'closed')), 'closed');
	} finally {
		upstream.closeAllConnections();
		await new Promise((resolve) => upstream.close(resolve));
	}
});

test('Ctrl+C stops the dev server while a proxied response is still streaming', async () => {
	const { upstream, config, port } = await streamingSite();
	const child = spawn(
		process.execPath,
		[path.join(dist, 'cli.js'), 'server', '--config', config],
		{
			stdio: ['ignore', 'pipe', 'inherit'],
		},
	);
	const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
	try {
		await new Promise((resolve, reject) => {
			let out = '';
			child.stdout.on('data', (chunk) => {
				out += chunk;
				if (out.includes('Location')) {
					resolve();
				}
			});
			child.once('exit', (code) => reject(new Error(`the server exited with ${code}`)));
		});
		await openStream(upstream, port);

		child.kill('SIGINT');
		assert.equal(await within5s(exited), 0);
	} finally {
		// Waited on, so that the next test finds the port free.
		child.kill('SIGKILL');
		await exited;
		upstream.closeAllConnections();
		await new Promise((resolve) => upstream.close(resolve));
	}
});

test('a second build in the same process renders a component edited since the first', async () => {
	const config = makeSite(0);
	const src = path.join(path.dirname(config), 'src');
	mkdirSync(path.join(src, '_parts'), { recursive: true });
	writeFileSync(
		path.join(src, '_parts', 'box.tsx'),
		'export const Box = () => <b>before</b>;\n',
	);
	writeFileSync(
		path.join(src, 'boxed.tsx'),
		"import { Box } from './_parts/box';\nexport default () => <p><Box /></p>;\n",
	);
	await build(config, { force: true });
	assert.equal(read(config, 'boxed.html'), '<p><b>before</b></p>');

	writeFileSync(
		path.join(src, '_parts', 'box.tsx'),
		'export const Box = () => <b>after</b>;\n',
	);
	await build(config, { force: true });

	assert.equal(read(config, 'boxed.html'), '<p><b>after</b></p>');
});

test('a page that throws fails the build with its path', async () => {
	const config = makeSite();
	writeFileSync(
		path.join(path.dirname(config), 'src', 'plain.tsx'),
		"export default () => { throw new Error('boom'); };\n",
	);

	await assert.rejects(build(config, {}), /plain\.tsx.*boom|boom.*plain\.tsx/s);
});

test('kamado build takes its globs from the cwd, also with the config file named through a symbolic link', () => {
	const config = makeSite(0);
	const site = path.dirname(config);
	mkdirSync(path.join(site, 'src', 'css'), { recursive: true });
	writeFileSync(path.join(site, 'src', 'css', 's.css'), 'a { color: red }\n');
	writeFileSync(path.join(site, 'src', 'css', 't.css'), 'b { color: red }\n');
	mkdirSync(path.join(site, 'src', 'js'), { recursive: true });
	writeFileSync(path.join(site, 'src', 'js', 'a.js'), 'console.log("a");\n');
	writeFileSync(path.join(site, 'src', 'js', 'b.js'), 'console.log("b");\n');
	const link = path.join(path.dirname(site), `${path.basename(site)}-link`);
	symlinkSync(site, link);
	const cli = path.join(dist, 'cli.js');
	const run = (...args) =>
		spawnSync(process.execPath, [cli, 'build', ...args], { cwd: site, encoding: 'utf8' });
	const built = (file) => existsSync(path.join(site, 'out', file));

	const selected = run(
		'--config',
		path.join(link, 'kamado.config.jsonc'),
		'src/css/s.css',
		'src/js/a.js',
		'src/plain.tsx',
	);
	assert.equal(selected.status, 0, selected.stderr);
	assert.deepEqual(
		['css/s.css', 'css/t.css', 'js/a.js', 'js/b.js', 'plain.html', 'index.html'].map(
			built,
		),
		[true, false, true, false, true, false],
	);

	const missing = run('src/nope.css');
	assert.equal(missing.status, 1);
	assert.match(missing.stderr, /target not found: src\/nope\.css/);

	const none = run('src/none/**');
	assert.equal(none.status, 0, none.stderr);
	assert.match(
		`${none.stdout}${none.stderr}`,
		/src\/none\/\*\*" matched no page, stylesheet or script/,
	);
});

test('kamado build refuses an html.includes entry that repeats an earlier one', () => {
	const config = makeSite(0);
	const site = path.dirname(config);
	writeFileSync(
		config,
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			build: { cacheDir: '.cache' },
			pages: { layouts: { dir: 'src/_layouts' }, ignore: ['_layouts/**', '_parts/**'] },
			html: {
				format: false,
				includes: [
					{ preset: 'includeComment', root: 'libs' },
					{ preset: 'includeComment', root: 'htdocs' },
				],
			},
		}),
	);

	try {
		const refused = spawnSync(process.execPath, [path.join(dist, 'cli.js'), 'build'], {
			cwd: site,
			encoding: 'utf8',
		});

		assert.equal(refused.status, 1, refused.stderr);
		assert.match(
			refused.stderr,
			/html\.includes\[1\]: html\.includes\[0\] already has the preset "includeComment", and only the first one is used: keep one, with the lowest common parent directory as its root \(or move the files into one directory\), and write the paths that start with "\/" from that root/,
		);
		assert.equal(existsSync(path.join(site, 'out', 'index.html')), false);
	} finally {
		rmSync(site, { recursive: true, force: true });
	}
});

test('pages lists the pages of the plan with their place in the tree, and renders and writes nothing', async () => {
	// `many` pages, and the three of the site itself (index, plain and static).
	const many = 30;
	const config = makeSite(many);
	const site = path.dirname(config);

	const map = await pages(config);

	assert.equal(map.version, 1);
	assert.equal(map.pages.length, many + 3);
	assert.deepEqual(map.warnings, []);
	const at = (url) => map.pages.find((p) => p.url === url);
	assert.deepEqual(at('/'), {
		url: '/',
		inputPath: path.join(site, 'src', 'index.tsx'),
		outputPath: path.join(site, 'out', 'index.html'),
		fileSlug: 'src',
		filePathStem: '/index',
		extension: '.tsx',
		depth: 0,
		parent: null,
		virtual: false,
		meta: { title: 'Home', layout: 'default' },
	});
	assert.deepEqual(at('/static.html')?.meta, { title: 'Static', layout: 'default' });
	assert.equal(at('/static.html')?.extension, '.html');
	assert.equal(at('/static.html')?.depth, 1);
	assert.equal(at('/many/p29.html')?.depth, 2);
	assert.equal(at('/many/p29.html')?.parent, '/many/');
	// Planned, not built: no output, and no cache of a plan that was not asked to be kept.
	assert.equal(existsSync(path.join(site, 'out')), false);
	assert.equal(existsSync(path.join(site, '.cache')), false);

	await pages(config, { incremental: true });
	assert.equal(existsSync(path.join(site, '.cache', 'plan-cache.bin')), true);
	assert.equal(existsSync(path.join(site, 'out')), false);
});

test('kamado pages writes the map to the standard output or to --out and tells the progress on the standard error', async () => {
	const many = 30;
	const count = many + 3;
	const config = makeSite(many);
	const site = path.dirname(config);
	const cli = path.join(dist, 'cli.js');
	const run = (...args) =>
		spawnSync(process.execPath, [cli, 'pages', ...args], { cwd: site, encoding: 'utf8' });
	// The CLI names the config by its real path (RFC §13), so the paths of the map are real ones.
	const expected = await pages(realpathSync(config));

	const toStdout = run('--config', config);
	assert.equal(toStdout.status, 0, toStdout.stderr);
	assert.deepEqual(JSON.parse(toStdout.stdout), expected);
	assert.match(
		toStdout.stderr,
		new RegExp(`^Reading pages\\.\\.\\.\\nListed ${count} pages in \\d+\\.\\ds\\n$`),
	);

	// A relative --out is relative to where the command was typed.
	const toFile = run('--config', config, '--out', 'maps/map.json');
	assert.equal(toFile.status, 0, toFile.stderr);
	assert.equal(toFile.stdout, '');
	assert.deepEqual(
		JSON.parse(readFileSync(path.join(site, 'maps', 'map.json'), 'utf8')),
		expected,
	);
	assert.match(
		toFile.stderr,
		new RegExp(
			`^Reading pages\\.\\.\\.\\nWrote maps/map\\.json \\(${count} pages\\) in \\d+\\.\\ds\\n$`,
		),
	);
	assert.equal(existsSync(path.join(site, 'out')), false);

	// A glob would be the targets of `build`: it is refused, not ignored.
	const extra = run('--config', config, 'src/**');
	assert.equal(extra.status, 1);
	assert.match(extra.stderr, /pages takes no arguments/);

	// So is a flag that it does not read: `--force` would not force anything.
	const forced = run('--config', config, '--force');
	assert.equal(forced.status, 1);
	assert.match(forced.stderr, /pages does not take --force/);
	assert.equal(forced.stdout, '');

	// A file name that cannot be written is said, with the name that was typed.
	const toDirectory = run('--config', config, '--out', 'maps');
	assert.equal(toDirectory.status, 1);
	assert.match(toDirectory.stderr, /cannot write maps: .*EISDIR/);
	assert.equal(run('--config', config, '--out', '').status, 1);

	// `--cache-dir` is relative to where the command was typed, and `--incremental` keeps the plan.
	const kept = run('--config', config, '--incremental', '--cache-dir', 'plan-cache');
	assert.equal(kept.status, 0, kept.stderr);
	assert.equal(existsSync(path.join(site, 'plan-cache', 'plan-cache.bin')), true);

	// `--out` is for `pages` alone: the other commands refuse it rather than ignore it.
	for (const command of ['build', 'server']) {
		const refused = spawnSync(
			process.execPath,
			[cli, command, '--config', config, '--out', 'x.json'],
			{
				cwd: site,
				encoding: 'utf8',
			},
		);
		assert.equal(refused.status, 1, command);
		assert.match(refused.stderr, new RegExp(`${command} does not take --out`));
	}
	assert.equal(existsSync(path.join(site, 'out')), false);

	// `server` refuses a positional and a flag it does not read (RFC §13), as `pages` does.
	const serverPositional = spawnSync(
		process.execPath,
		[cli, 'server', '--config', config, 'foo'],
		{ cwd: site, encoding: 'utf8' },
	);
	assert.equal(serverPositional.status, 1);
	assert.match(serverPositional.stderr, /server takes no arguments/);
	const serverForce = spawnSync(
		process.execPath,
		[cli, 'server', '--config', config, '--force'],
		{ cwd: site, encoding: 'utf8' },
	);
	assert.equal(serverForce.status, 1);
	assert.match(serverForce.stderr, /server does not take --force/);

	const help = run('--help');
	assert.equal(help.status, 0);
	assert.match(help.stdout, /kamado pages {12}\[--out <file>\]/);
});

test('the addon answers pages with a list and, apart from it, its count and its warnings', () => {
	// Two pairs of pages that go to one URL: two warnings, with a quote in one of them.
	const site = mkdtempSync(path.join(tmpdir(), 'kd-pages-shape-'));
	mkdirSync(path.join(site, 'src'), { recursive: true });
	const config = path.join(site, 'kamado.config.jsonc');
	writeFileSync(
		config,
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			build: { cacheDir: '.cache' },
			pages: { outputPathField: 'path' },
		}),
	);
	for (const [file, url] of [
		['a1', '/x/a"1".html'],
		['a2', '/x/a"1".html'],
		['b1', '/x/b.html'],
		['b2', '/x/b.html'],
		['c', '/x/c.html'],
	]) {
		writeFileSync(
			path.join(site, 'src', `${file}.html`),
			`---\npath: ${JSON.stringify(url)}\n---\n<p>${file}</p>\n`,
		);
	}
	try {
		const answer = native().pages(config, '{}');
		assert.deepEqual(Object.keys(answer).toSorted(), ['map', 'summary']);
		assert.equal(typeof answer.map, 'string');
		assert.equal(typeof answer.summary, 'string');
		const map = JSON.parse(answer.map);
		const summary = JSON.parse(answer.summary);
		assert.deepEqual(Object.keys(summary).toSorted(), ['count', 'warnings']);
		assert.equal(summary.count, map.pages.length);
		assert.equal(summary.count, 3);
		assert.equal(summary.warnings.length, 2);
		assert.deepEqual(summary.warnings, map.warnings);
		assert.ok(summary.warnings.some((w) => w.includes('a"1".html')));
		// The same list is what `pages()` reads from the text.
		assert.equal(answer.map.includes('\n'), false);
	} finally {
		rmSync(site, { recursive: true, force: true });
	}
});

test('the addon throws for a plan that cannot be made, and for arguments that are not strings', () => {
	const site = mkdtempSync(path.join(tmpdir(), 'kd-pages-error-'));
	mkdirSync(path.join(site, 'src'), { recursive: true });
	const config = path.join(site, 'kamado.config.jsonc');
	writeFileSync(
		config,
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			pages: { overrides: 'missing.json' },
		}),
	);
	try {
		assert.throws(() => native().pages(config, '{}'), /cannot read pages\.overrides/);
		assert.throws(
			() => native().pages(config),
			/pages: expected \(configPath, optionsJson\) strings/,
		);
	} finally {
		rmSync(site, { recursive: true, force: true });
	}
});

test('pages.files: [] builds the styles and scripts and no page (MIGRATION §2)', async () => {
	const site = realpathSync(mkdtempSync(path.join(tmpdir(), 'kd-pipeline-no-pages-')));
	mkdirSync(path.join(site, 'src'), { recursive: true });
	writeFileSync(path.join(site, 'package.json'), '{}');
	writeFileSync(path.join(site, 'src', 'index.html'), '<p>not a page</p>\n');
	writeFileSync(path.join(site, 'src', 'a.css'), 'a { color: red; }\n');
	const config = path.join(site, 'kamado.config.jsonc');
	writeFileSync(
		config,
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			build: { cacheDir: '.cache' },
			pages: { files: [] },
		}),
	);
	try {
		const report = await build(config, {});
		assert.equal(report.pages.length, 0);
		assert.ok(existsSync(path.join(site, 'out', 'a.css')));
		assert.ok(!existsSync(path.join(site, 'out', 'index.html')));
	} finally {
		rmSync(site, { recursive: true, force: true });
	}
});
