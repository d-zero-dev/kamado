/**
 * An import through the built addon and the built Node side (RFC §14.2, "同期"): the pages are
 * listed by the core, a script (`{ read }`, with no `select` and no `write`) is run in a process
 * of its own, the difference is found, and the edits are applied by the core as one batch.
 * Without `select` every page and every key is in the range, so what `read` returns is taken as
 * the whole of the pages; with `select` (laws 2 and 3 are also made from a seed with it) only the
 * pages and keys it names are set to what `read` returns, and every byte of the rest stays. The unit tests of `diff.ts` and `session.ts` use a core that is made
 * up; this is where the laws that make a sync right are shown to hold with the real one:
 *
 * 1. what a script is given and returns unchanged changes nothing;
 * 2. what is applied makes the pages what the script returned (url, virtual, metadata);
 * 3. what was applied, returned again, changes nothing;
 * 4. a script that fails, or a file that changes meanwhile, leaves every byte as it was;
 * 5. a value or a key written as the worst text it can be is read back as it was written.
 *
 * The cases of (2) and (3) are made from a seed, so that a failure is the same on every run and
 * says which seed it was. Each seed is run twice: on a site with no `ui` settings, and on one
 * whose `ui.keys.<key>.newKeyOrigin` sends some keys to `pages.overrides`. The laws alone would
 * not show a key written in the wrong file (the list reads the same from either), so the second
 * run also looks at where each key was written, and at (4) when `pages.overrides` changes.
 *
 * Run: `cargo build --release -p kd_napi`, `yarn build`, then
 * `node --test crates/kd_napi/check/sync.check.mjs`. Not named `*.test.*` on purpose so that vitest
 * does not pick it up: it needs the native build.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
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
/** Where the scripts are: not in the site, whose bytes a refused sync must leave as they were. */
const scriptsDir = mkdtempSync(path.join(tmpdir(), 'kd-sync-scripts-'));
process.on('exit', () => rmSync(scriptsDir, { recursive: true, force: true }));

const { native } = await import(pathToFileURL(path.join(dist, 'native.js')).href);
const { prepareSync } = await import(
	pathToFileURL(path.join(dist, 'sync', 'session.js')).href
);

/**
 * A small generator that gives the same numbers for the same seed.
 * @param seed
 */
function random(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 1_831_565_813) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

const HOSTILE_VALUES = [
	'plain',
	'quote"s',
	"it's",
	'back`tick',
	'${interpolated}',
	'*/ end of comment',
	'line\nbreak',
	'---',
	'a: b',
	'# not a comment',
	'__proto__',
	'</script>',
	'ü日本語😀',
	'back\\slash',
	'',
	' padded ',
	'null',
	'true',
	'123',
	1,
	2.5,
	-3,
	true,
	false,
	null,
	['a', 'b', "c'd"],
	[],
	{ k: 'v', n: [1, { deep: '"' }] },
	{},
	'cr\r\nlf',
	'tab\there',
	'yes',
	'no',
	'~',
	'0x1f',
	'1e3',
	// what other readers of front matter take for a date or a number
	'2026-11-25',
	'2026-11-25 10:00:00',
	'1_000',
	'0b101',
	'12:30:45',
	'1:30',
	// long text that a block scalar holds, with the line breaks at its end that decide how
	'long text\nof two lines\n',
	'long text\nof two lines\n\n\n',
	'one long line of text that a folded block would fold at the width of the lines it had',
	'- x',
	'*alias',
	'&anchor',
	'!tag',
	'|',
	'>',
	'%x',
	'@x',
	' ',
	'x'.repeat(3000),
	Number.MAX_SAFE_INTEGER,
	// characters that are not seen (a right-to-left override, a zero width space, an isolate, the
	// soft hyphen, a line separator, the bell, NEL, one beyond U+FFFF): written as escapes, read
	// back as the same value
	'a\u202Eb',
	'\u200Bx',
	'\u2066x\u2069',
	'soft\u00ADhyphen',
	'line\u2028sep',
	'bell\u0007',
	'nel\u0085',
	'astral\u{1D173}',
	'long\u200Btext\nof two lines\n',
	['x\u202E', { 'k\u2066': 'v\u200B' }],
];

/**
 * A site with an HTML page with a sidecar, HTML pages in directories, a TSX page, and a
 * `pages.overrides` file with a virtual page and an entry of a page that has a file.
 * @param {object} [config] - Added to the config
 * @returns {{ root: string, config: string, write: (rel: string, text: string) => void, read: (rel: string) => string }} the site
 */
function makeSite(config = {}) {
	const root = mkdtempSync(path.join(tmpdir(), 'kd-sync-'));
	const write = (rel, text) => {
		mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
		writeFileSync(path.join(root, rel), text);
	};
	write(
		'kamado.config.jsonc',
		JSON.stringify({
			dir: { input: 'src', output: 'out' },
			build: { cacheDir: '.cache' },
			pages: { overrides: 'pages.overrides.json', ...config.pages },
			...(config.ui === undefined ? {} : { ui: config.ui }),
		}),
	);
	write('src/index.html', '---\ntitle: Home\nlayout: top\n---\n<p>home</p>\n');
	write('src/index.json', '{\n\t// the side\n\t"order": 1\n}\n');
	write('src/about/index.html', '---\ntitle: About\n---\n<p>about</p>\n');
	write(
		'src/about/history.html',
		'---\ntitle: History\ntags: [a, b]\n---\n<p>history</p>\n',
	);
	write('src/service/index.html', '---\ntitle: Service\n---\n<p>service</p>\n');
	write(
		'src/news/item.tsx',
		"export const meta = { title: 'News', n: 1 };\nexport default () => null;\n",
	);
	write(
		'pages.overrides.json',
		'{\n\t"version": 1,\n\t"pages": [\n\t\t{ "url": "/about/", "meta": { "navHidden": false } },\n\t\t{ "url": "/ext/", "virtual": true, "meta": { "title": "Ext", "flag": true } },\n\t\t{ "url": "/ext2/", "virtual": true }\n\t]\n}\n',
	);
	return {
		root,
		config: path.join(root, 'kamado.config.jsonc'),
		write,
		read: (rel) => readFileSync(path.join(root, rel), 'utf8'),
	};
}

/**
 * Every file under a directory, by path, with a hash of its bytes: what a refused sync must leave
 * exactly as it was (the cache and the output are not part of the site).
 * @param {string} root - The site
 * @returns {Record<string, string>} the files
 */
function tree(root) {
	const out = {};
	const walk = (dir) => {
		for (const name of readdirSync(dir).toSorted()) {
			if (name === '.cache' || name === 'out') {
				continue;
			}
			const file = path.join(dir, name);
			if (statSync(file).isDirectory()) {
				walk(file);
			} else {
				out[path.relative(root, file)] = createHash('sha256')
					.update(readFileSync(file))
					.digest('hex');
			}
		}
	};
	walk(root);
	return out;
}

/**
 * Opens the editor, and gives what the sync needs of it and the means to let it go.
 * @param site
 */
function open(site) {
	const handle = native().uiOpen(site.config, '{}');
	return {
		handle,
		editor: { handle, ...native() },
		pages: () => JSON.parse(native().uiSyncPages(handle)),
		close: () => native().uiClose(handle),
	};
}

let scriptCount = 0;
/**
 * Writes a script that returns `rows` (or runs `body`), and gives its path.
 * @param site
 * @param rows
 */
function scriptReturning(site, rows) {
	const file = path.join(scriptsDir, `script-${scriptCount++}.mjs`);
	writeFileSync(file, `export default { read: async () => ${JSON.stringify(rows)} };`);
	return file;
}

const prepare = (opened, site, file, extra = {}) =>
	prepareSync({
		editor: opened.editor,
		script: file,
		cwd: site.root,
		onLog: () => {},
		...extra,
	});

/**
 * What a script is given: the entries of `kamado pages`, without the hashes and the locks.
 * @param snapshot
 */
const given = (snapshot) =>
	snapshot.pages.map((page) =>
		Object.fromEntries(
			Object.entries(page).filter(([key]) => key !== 'hashes' && key !== 'locked'),
		),
	);

test('law 1: the pages returned as they were given change nothing', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const before = tree(site.root);
		const prepared = await prepare(
			opened,
			site,
			scriptReturning(site, given(opened.pages())),
		);
		assert.equal(prepared.kind, 'nochange');
		// `read` without `write` is an import, and without `select` it is about every page
		assert.equal(prepared.direction, 'import');
		assert.deepEqual(tree(site.root), before);
		// by the url alone is the same
		const urls = opened.pages().pages.map((page) => ({ url: page.url }));
		const byUrl = await prepare(opened, site, scriptReturning(site, urls));
		assert.equal(byUrl.kind, 'nochange');
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

/**
 * Makes the rows a script returns from the pages the site has, by what a seed says: each page is
 * kept, removed, moved to another URL, made virtual, given its file, or given other metadata;
 * some pages trade URLs; and pages are added. Only what the core can make is asked.
 * @param {ReturnType<typeof random>} next - The numbers
 * @param {object} snapshot - What the core listed
 * @returns {{ rows: object[], exchanged: boolean }} the rows, and whether two pages trade urls
 */
function rowsFrom(next, snapshot) {
	let exchanged = false;
	const pick = (items) => items[Math.floor(next() * items.length)];
	const rows = [];
	// the body each page that keeps its file must have afterwards, by the url it ends with
	const bodies = new Map();
	const markerOf = (page) => {
		if (page.virtual || page.extension !== '.html') {
			return;
		}
		return /<p>([^<]*)<\/p>/u.exec(readFileSync(page.inputPath, 'utf8'))?.[1];
	};
	let counter = 0;
	// urls of every shape a page can have: a directory, a file, a name that is not ASCII, a depth
	const fresh = () => {
		const n = counter++;
		return pick([`/gen${n}/`, `/gen${n}.html`, `/ゲン${n}/`, `/deep/gen/${n}/`]);
	};
	const placeOf = (url) =>
		url.endsWith('/') ? `${url.slice(1)}index.html` : url.slice(1);
	const pages = snapshot.pages.filter((page) => page.url !== '/');
	const root = snapshot.pages.find((page) => page.url === '/');
	const remaining = [...(root ? [root] : []), ...pages];
	const removed = [];
	const moved = [];
	// two pages that trade urls
	if (next() < 0.25) {
		const files = remaining.filter((page) => !page.virtual && page.url !== '/');
		if (files.length >= 2) {
			const [a, b] = [files[0], files[1]];
			const relative = (page) => path.relative(snapshot.inputDir, page.inputPath);
			const c = files.length >= 3 && next() < 0.4 ? files[2] : undefined;
			if (c === undefined) {
				rows.push(
					{ url: b.url, inputPath: relative(a) },
					{ url: a.url, inputPath: relative(b) },
				);
				bodies.set(b.url, markerOf(a));
				bodies.set(a.url, markerOf(b));
			} else {
				// three pages that pass their urls round
				rows.push(
					{ url: b.url, inputPath: relative(a) },
					{ url: c.url, inputPath: relative(b) },
					{ url: a.url, inputPath: relative(c) },
				);
				bodies.set(b.url, markerOf(a));
				bodies.set(c.url, markerOf(b));
				bodies.set(a.url, markerOf(c));
				remaining.splice(remaining.indexOf(c), 1);
			}
			remaining.splice(remaining.indexOf(a), 1);
			remaining.splice(remaining.indexOf(b), 1);
			exchanged = true;
		}
	}
	for (const page of remaining) {
		const roll = next();
		const relative =
			page.inputPath === null ? null : path.relative(snapshot.inputDir, page.inputPath);
		let row = { url: page.url };
		if (page.virtual) {
			row.virtual = true;
		} else {
			row.inputPath = relative;
		}
		if (roll < 0.1 && page.url !== '/') {
			removed.push(page.url);
			continue; // removed
		}
		if (roll < 0.25 && page.url !== '/' && !page.virtual) {
			row.url = fresh(); // the url moves, the file is the same page
			moved.push({ row, page });
		} else if (roll < 0.33 && !page.virtual) {
			row = { url: page.url, virtual: true }; // virtual
		} else if (roll < 0.43 && page.virtual) {
			row = { url: page.url, virtual: false }; // given its file
		} else if (roll < 0.5 && page.virtual && page.url !== '/') {
			row = { url: fresh(), virtual: true }; // a virtual page that is somewhere else is another page
		}
		if (next() < 0.5) {
			const meta = structuredClone(page.meta);
			const keys = Object.keys(meta);
			const change = next();
			if (change < 0.35 && keys.length > 0) {
				meta[pick(keys)] = pick(HOSTILE_VALUES);
			} else if (change < 0.7) {
				meta[`added${Math.floor(next() * 4)}`] = pick(HOSTILE_VALUES);
			} else if (keys.length > 0 && change < 0.9) {
				delete meta[pick(keys)];
			} else {
				// every key goes
				for (const key of keys) {
					delete meta[key];
				}
			}
			row.meta = meta;
		}
		rows.push(row);
	}
	// a page that moves to the url of a page that goes: the place is free once the batch is made
	if (removed.length > 0 && moved.length > 0 && next() < 0.6) {
		const { row } = moved[0];
		const taken = rows.some((other) => other.url === removed[0]);
		if (!taken) {
			row.url = removed[0];
		}
	}
	for (const row of rows) {
		const page = snapshot.pages.find(
			(candidate) =>
				!candidate.virtual &&
				row.inputPath !== undefined &&
				path.relative(snapshot.inputDir, candidate.inputPath ?? '') === row.inputPath,
		);
		if (page !== undefined && row.virtual !== true && !bodies.has(row.url)) {
			bodies.set(row.url, markerOf(page));
		}
	}
	// pages that are new
	const additions = Math.floor(next() * 4);
	for (let i = 0; i < additions; i += 1) {
		const kind = next();
		const url = fresh();
		const meta =
			next() < 0.6 ? { title: pick(HOSTILE_VALUES), n: pick(HOSTILE_VALUES) } : undefined;
		if (kind < 0.35) {
			rows.push({ url, virtual: true, ...(meta ? { meta } : {}) });
		} else if (kind < 0.7) {
			rows.push({
				url,
				virtual: false,
				inputPath: placeOf(url),
				...(meta ? { meta } : {}),
			});
		} else {
			rows.push({ url, virtual: false, ...(meta ? { meta } : {}) });
		}
	}
	// the order of the rows means nothing
	for (let i = rows.length - 1; i > 0; i -= 1) {
		const j = Math.floor(next() * (i + 1));
		const swapped = rows[i];
		rows[i] = rows[j];
		rows[j] = swapped;
	}
	return { rows, exchanged, bodies };
}

/**
 * The difference between what the pages are now and what was returned, in the terms of law 2:
 * the same urls, the virtual flag where it was given, and the metadata where it was given.
 * @param {object} snapshot - The pages now
 * @param {object[]} rows - What the script returned
 * @returns {string[]} what differs
 */
function differences(snapshot, rows) {
	const out = [];
	const now = new Map(snapshot.pages.map((page) => [page.url, page]));
	for (const row of rows) {
		const page = now.get(row.url);
		if (page === undefined) {
			out.push(`${row.url} is missing`);
			continue;
		}
		if (row.virtual !== undefined && page.virtual !== row.virtual) {
			out.push(`${row.url} virtual is ${page.virtual}, not ${row.virtual}`);
		}
		if (row.meta !== undefined) {
			try {
				assert.deepEqual(page.meta, row.meta);
			} catch (error) {
				out.push(
					`${row.url} meta: ${error.message.split('\n').slice(0, 12).join(' | ')}`,
				);
			}
		}
	}
	const returned = new Set(rows.map((row) => row.url));
	for (const url of now.keys()) {
		if (!returned.has(url)) {
			out.push(`${url} is there and was not returned`);
		}
	}
	return out;
}

/**
 * The keys that the second setting sends to `pages.overrides`. The other keys the seeds add
 * (`added2`, `added3`, `n`) stay in the file of the page, so that one batch writes both places.
 */
const KEYS_IN_OVERRIDES = ['added0', 'added1', 'title'];

/**
 * The site of the second setting. `/service/` has an entry in `pages.overrides` too, so that
 * enough seeds add a key to an entry that is there: the one entry of `makeSite()` is met by too
 * few of them.
 *
 * @returns {ReturnType<typeof makeSite>} the site
 */
function makeSiteWithKeysInOverrides() {
	const site = makeSite({
		ui: {
			keys: Object.fromEntries(
				KEYS_IN_OVERRIDES.map((key) => [key, { newKeyOrigin: 'overrides' }]),
			),
		},
	});
	const overrides = JSON.parse(site.read('pages.overrides.json'));
	overrides.pages.push({ url: '/service/', meta: { navHidden: true } });
	site.write('pages.overrides.json', `${JSON.stringify(overrides, null, '\t')}\n`);
	return site;
}

/**
 * @param {object} site
 * @param {string} url
 * @returns {object | undefined} the entry of the page in `pages.overrides`
 */
const entryOf = (site, url) =>
	JSON.parse(site.read('pages.overrides.json')).pages.find((entry) => entry.url === url);

/**
 * The sidecar of a page file, which may have comment lines.
 * @param {string} inputPath - The page file
 * @returns {object} what the sidecar has, or nothing when there is none
 */
function sidecarOf(inputPath) {
	const file = inputPath.replace(/\.[^./]+$/u, '.json');
	return existsSync(file)
		? JSON.parse(readFileSync(file, 'utf8').replaceAll(/^\s*\/\/.*$/gmu, ''))
		: {};
}

/**
 * The keys that the page files have themselves, as the core reads them on a copy of the site with
 * no sidecar and no entry in `pages.overrides`.
 * @param {object} site
 * @returns {Map<string, object>} the metadata of each page file, by url
 */
function inFileMetaOf(site) {
	const root = mkdtempSync(path.join(tmpdir(), 'kd-sync-files-'));
	try {
		cpSync(site.root, root, {
			recursive: true,
			filter: (from) => !['.cache', 'out'].includes(path.basename(from)),
		});
		for (const name of readdirSync(path.join(root, 'src'), { recursive: true })) {
			if (name.endsWith('.json')) {
				rmSync(path.join(root, 'src', name));
			}
		}
		writeFileSync(path.join(root, 'pages.overrides.json'), '{"version":1,"pages":[]}\n');
		const opened = open({ config: path.join(root, 'kamado.config.jsonc') });
		try {
			return new Map(opened.pages().pages.map((page) => [page.url, page.meta]));
		} finally {
			opened.close();
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

/**
 * Where each key that a page with a file has after the rows are applied must be (RFC §14.2, "書く
 * 場所（出所）"): a key the page had stays where it was, and a new one goes where the config says. A
 * page that is given its file takes the keys of its entry into the file. A row with no `meta`
 * leaves the keys as they are. Read before the rows are applied.
 * @param {object} site
 * @param {object} snapshot - What the core listed
 * @param {object[]} rows - What the script returns
 * @returns {{ url: string, key: string, where: 'overrides' | 'sidecar' | 'inFile', way: 'kept' | 'moved' | 'newPage' | 'materialized' | 'intoEntry' | 'entryAdded' }[]} the keys
 */
function keyPlacesOf(site, snapshot, rows) {
	const out = [];
	for (const row of rows) {
		// a row that names its file is that page wherever it goes; a new page has no old one
		const old =
			row.inputPath === undefined
				? snapshot.pages.find((page) => page.url === row.url)
				: (snapshot.pages.find(
						(page) =>
							!page.virtual &&
							path.relative(snapshot.inputDir, page.inputPath) === row.inputPath,
					) ?? snapshot.pages.find((page) => page.virtual && page.url === row.url));
		if (row.virtual ?? old?.virtual ?? false) {
			continue;
		}
		const entry = old === undefined ? undefined : entryOf(site, old.url);
		for (const key of Object.keys(row.meta ?? old?.meta ?? {})) {
			const newPlace = KEYS_IN_OVERRIDES.includes(key) ? 'overrides' : 'inFile';
			let where = newPlace;
			let way;
			if (old === undefined) {
				way = 'newPage';
			} else if (Object.hasOwn(old.meta, key)) {
				if (old.virtual) {
					where = 'inFile';
					way = 'moved';
				} else {
					where = Object.hasOwn(entry?.meta ?? {}, key)
						? 'overrides'
						: Object.hasOwn(sidecarOf(old.inputPath), key)
							? 'sidecar'
							: 'inFile';
					way = 'kept';
				}
			} else if (old.virtual) {
				way = 'materialized';
			} else {
				way = entry === undefined ? 'entryAdded' : 'intoEntry';
			}
			out.push({ url: row.url, key, where, way });
		}
	}
	return out;
}

/**
 * Asserts that each key is where it must be, and in no other of the three places.
 * @param {object} site
 * @param {object} after - What the core lists after the rows are applied
 * @param {ReturnType<typeof keyPlacesOf>} places
 * @param {string} note
 */
function assertWrittenWhereTheConfigSays(site, after, places, note) {
	if (places.length === 0) {
		return;
	}
	const inFile = inFileMetaOf(site);
	for (const { url, key, where } of places) {
		const { inputPath } = after.pages.find((page) => page.url === url);
		assert.ok(inFile.has(url), `${note}\n${url} is a page file`);
		assert.deepEqual(
			{
				overrides: Object.hasOwn(entryOf(site, url)?.meta ?? {}, key),
				sidecar: Object.hasOwn(sidecarOf(inputPath), key),
				inFile: Object.hasOwn(inFile.get(url), key),
			},
			{
				overrides: where === 'overrides',
				sidecar: where === 'sidecar',
				inFile: where === 'inFile',
			},
			`${note}\n${url} ${key} is written in ${where}`,
		);
	}
}

/**
 * The same script on another site like the one it was made for, with `pages.overrides` changed
 * after the script was given the pages: every edit of a sync expects the hash of that file,
 * whichever files it writes, so the whole batch is refused.
 * @param {() => object} build - Makes the site
 * @param {string} file - The script
 * @param {string} note
 */
async function assertRefusedWhenPagesOverridesChanges(build, file, note) {
	const site = build();
	const opened = open(site);
	try {
		const prepared = await prepare(opened, site, file);
		assert.equal(prepared.kind, 'review', note);
		site.write('pages.overrides.json', `${site.read('pages.overrides.json')}\n`);
		const before = tree(site.root);
		const applied = prepared.apply();
		assert.equal(applied.ok, false, note);
		assert.equal(applied.code, 'conflict', note);
		assert.deepEqual(tree(site.root), before, note);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
}

/**
 * Counts which ways the keys of one batch went.
 * @param {Record<string, number>} counts - Added to
 * @param {ReturnType<typeof keyPlacesOf>} places
 */
function countPlaces(counts, places) {
	const count = (name) => {
		counts[name] = (counts[name] ?? 0) + 1;
	};
	const fresh = new Set();
	for (const { where, way } of places) {
		if (way === 'kept') {
			count(`kept in ${where}`);
		} else if (way !== 'moved') {
			fresh.add(where);
			// apart from the kinds of change of the summary, which have a `materialized` too
			count(where === 'overrides' ? `key ${way}` : 'new key in file');
		}
	}
	if (fresh.size > 1) {
		count('with new keys in both places');
	}
}

/** The two settings every seed is run with. */
const SETTINGS = [
	{ label: '', build: () => makeSite(), checksPlace: false },
	{
		label: ', with newKeyOrigin (where keys are written, and law 4)',
		build: makeSiteWithKeysInOverrides,
		checksPlace: true,
	},
];

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

/**
 * The tests of laws 2 and 3 from the seeds, for one of the settings.
 * @param {(typeof SETTINGS)[number]} setting
 */
function testSeeds({ label, build, checksPlace }) {
	/** How many changes of each kind the seeds made: a law that is checked on nothing shows nothing. */
	const made = {};
	let seedsRun = 0;

	for (const seed of SEEDS) {
		test(`laws 2 and 3${label}: seed ${seed} is applied as the script returned it, and returned again changes nothing`, async () => {
			const site = build();
			const opened = open(site);
			try {
				const snapshot = opened.pages();
				const { rows, exchanged, bodies } = rowsFrom(random(seed), snapshot);
				const places = checksPlace ? keyPlacesOf(site, snapshot, rows) : [];
				const file = scriptReturning(site, rows);
				const prepared = await prepare(opened, site, file);
				seedsRun += 1;
				if (prepared.kind === 'nochange') {
					made.nochange = (made.nochange ?? 0) + 1;
					assert.deepEqual(differences(opened.pages(), rows), []);
					return;
				}
				assert.equal(
					prepared.kind,
					'review',
					`seed ${seed}: ${JSON.stringify(prepared.problems ?? prepared.message)}`,
				);
				for (const [kind, count] of Object.entries(prepared.summary.counts)) {
					made[kind] = (made[kind] ?? 0) + count;
				}
				if (exchanged) {
					made.exchanged = (made.exchanged ?? 0) + 1;
				}
				const applied = prepared.apply();
				assert.equal(
					applied.ok,
					true,
					`seed ${seed}: the core refused: ${JSON.stringify(applied)}\nrows: ${JSON.stringify(rows)}`,
				);
				// law 2
				assert.deepEqual(
					differences(opened.pages(), rows),
					[],
					`seed ${seed}\nrows: ${JSON.stringify(rows)}`,
				);
				assertWrittenWhereTheConfigSays(
					site,
					opened.pages(),
					places,
					`seed ${seed}\nrows: ${JSON.stringify(rows)}`,
				);
				countPlaces(made, places);
				if (places.some((place) => place.where === 'overrides' && place.way !== 'kept')) {
					for (const kind of ['movedUrl', 'virtualized', 'deleted']) {
						if (prepared.summary.counts[kind] > 0) {
							made[`with ${kind}`] = (made[`with ${kind}`] ?? 0) + 1;
						}
					}
					await assertRefusedWhenPagesOverridesChanges(build, file, `seed ${seed}`);
					made.refused = (made.refused ?? 0) + 1;
				}
				// no page that keeps its file loses its body, whatever moved around it
				const after = opened.pages();
				for (const [url, marker] of bodies) {
					if (marker === undefined) {
						continue;
					}
					const kept = after.pages.find((page) => page.url === url);
					assert.ok(kept && !kept.virtual, `seed ${seed}: ${url} has a file`);
					assert.ok(
						readFileSync(kept.inputPath, 'utf8').includes(`<p>${marker}</p>`),
						`seed ${seed}: the body of ${url} is not ${marker} any more\nrows: ${JSON.stringify(rows)}`,
					);
				}
				// law 3: the same rows again. Not for two pages that traded urls: after the trade the
				// list holds the same pairs of url and file as before it, so the rows (which name
				// the pairs the pages had before) say the same thing as they did and trade the pages
				// again. A script that returns what it is given, as it is each time, does not meet this.
				if (exchanged) {
					return;
				}
				const again = await prepare(opened, site, file);
				assert.equal(
					again.kind,
					'nochange',
					`seed ${seed}: returned again it is ${again.kind}: ${JSON.stringify(again.summary?.changes ?? again.problems ?? again.message)}\nrows: ${JSON.stringify(rows)}`,
				);
				// and what is on disk is what a new editor reads (nothing is only in memory)
				const fresh = open(site);
				try {
					assert.deepEqual(differences(fresh.pages(), rows), []);
				} finally {
					fresh.close();
				}
			} finally {
				opened.close();
				rmSync(site.root, { recursive: true, force: true });
			}
		});
	}

	test(`the seeds made every kind of change, in numbers that mean something${label}`, (t) => {
		if (seedsRun !== SEEDS.length) {
			// run by itself (a test name pattern): there is nothing counted to look at
			t.skip('the seeds were not all run');
			return;
		}
		for (const kind of [
			'added',
			'deleted',
			'movedUrl',
			'virtualized',
			'materialized',
			'meta',
			'exchanged',
			...(checksPlace
				? [
						'key entryAdded',
						'key intoEntry',
						'key newPage',
						'key materialized',
						'new key in file',
						'with new keys in both places',
						'kept in inFile',
						'kept in overrides',
						'kept in sidecar',
						'refused',
						'with movedUrl',
						'with virtualized',
						'with deleted',
					]
				: []),
		]) {
			assert.ok(
				(made[kind] ?? 0) >= 5,
				`${kind}: ${made[kind] ?? 0} in ${SEEDS.length} seeds`,
			);
		}
	});
}

for (const setting of SETTINGS) {
	testSeeds(setting);
}

/**
 * Makes a script with `select`, from what a seed says: some of the pages are in the range, each
 * with some of its keys (and maybe a key it does not have yet), and `virtual` named or not.
 * What `read` returns changes only what is named: the keys are given another value, taken away,
 * or kept, and a page whose `virtual` is named is made virtual or given its file, or kept.
 * @param {ReturnType<typeof random>} next - The numbers
 * @param {object} snapshot - What the core listed
 * @returns {{ select: object[], read: object[], expected: Map<string, { virtual: boolean, meta: object }>, selected: Set<string>, kinds: Record<string, number> }} the rows and what the pages must be afterwards
 */
function selectCaseFrom(next, snapshot) {
	const pick = (items) => items[Math.floor(next() * items.length)];
	const select = [];
	const read = [];
	const expected = new Map();
	const selected = new Set();
	const kinds = {};
	const count = (kind) => {
		kinds[kind] = (kinds[kind] ?? 0) + 1;
	};
	for (const page of snapshot.pages) {
		expected.set(page.url, { virtual: page.virtual, meta: structuredClone(page.meta) });
		if (next() >= 0.55) {
			continue;
		}
		selected.add(page.url);
		const namesVirtual = next() < 0.4;
		// where the file is is named only by a page that keeps its file and whose `virtual` is not named
		const namesPlace = !page.virtual && !namesVirtual && next() < 0.5;
		const keys = Object.keys(page.meta);
		const chosen = keys.filter(() => next() < 0.5);
		const added = `added${Math.floor(next() * 3)}`;
		if (!(added in page.meta) && next() < 0.4) {
			chosen.push(added);
		}
		const namesMeta = chosen.length > 0 || next() < 0.2;
		const selectRow = { url: page.url };
		const readRow = { url: page.url };
		if (namesPlace) {
			const place = path.relative(snapshot.inputDir, page.inputPath);
			selectRow.inputPath = place;
			readRow.inputPath = place;
		}
		if (namesVirtual) {
			selectRow.virtual = page.virtual;
			const flips = next() < 0.5;
			readRow.virtual = flips ? !page.virtual : page.virtual;
			expected.get(page.url).virtual = readRow.virtual;
			count(flips ? 'virtualNamedFlipped' : 'virtualNamedKept');
		} else if (page.virtual) {
			count('virtualNotNamed');
		}
		if (namesMeta) {
			selectRow.meta = Object.fromEntries(chosen.map((key) => [key, '']));
			readRow.meta = {};
			const after = expected.get(page.url).meta;
			let changesAKey = false;
			for (const key of chosen) {
				const roll = next();
				if (roll < 0.55) {
					const value = pick(HOSTILE_VALUES);
					readRow.meta[key] = value;
					after[key] = value;
					changesAKey = true;
					count(key in page.meta ? 'keyChanged' : 'keyAdded');
				} else if (roll < 0.7) {
					delete after[key];
					changesAKey = key in page.meta || changesAKey;
					count('keyDeleted');
				} else if (key in page.meta) {
					readRow.meta[key] = page.meta[key];
				}
			}
			if (changesAKey && chosen.length < keys.length + (chosen.includes(added) ? 1 : 0)) {
				count('someKeysOnly');
			}
		}
		select.push(selectRow);
		read.push(readRow);
	}
	if (selected.size > 0 && selected.size < snapshot.pages.length) {
		count('somePagesOnly');
	}
	return { select, read, expected, selected, kinds };
}

/**
 * Writes a script that has `select` and `read`, and gives its path.
 * @param {object[]} select
 * @param {object[]} read
 */
function scriptWithSelect(select, read) {
	const file = path.join(scriptsDir, `script-${scriptCount++}.mjs`);
	writeFileSync(
		file,
		`export default { select: () => ${JSON.stringify(select)}, read: async () => ${JSON.stringify(read)} };`,
	);
	return file;
}

/**
 * The tests of laws 2 and 3 with `select` from the seeds, for one of the settings.
 * @param {(typeof SETTINGS)[number]} setting
 */
function testSeedsWithSelect({ label, build, checksPlace }) {
	/** How many changes of each kind the seeds with `select` made. */
	const madeWithSelect = {};
	let selectSeedsRun = 0;

	for (const seed of SEEDS) {
		test(`laws 2 and 3 with select${label}: seed ${seed} changes only what select names, leaves the rest as it was, and returned again changes nothing`, async () => {
			const site = build();
			const opened = open(site);
			try {
				const snapshot = opened.pages();
				const { select, read, expected, selected, kinds } = selectCaseFrom(
					random(seed + 100_000),
					snapshot,
				);
				const note = `seed ${seed}\nselect: ${JSON.stringify(select)}\nread: ${JSON.stringify(read)}`;
				const before = tree(site.root);
				// the files a page in the range may change: its own, its sidecar, and pages.overrides
				const mayChange = new Set(selected.size > 0 ? ['pages.overrides.json'] : []);
				for (const page of snapshot.pages) {
					if (selected.has(page.url) && page.inputPath !== null && !page.virtual) {
						const file = path.relative(site.root, page.inputPath);
						mayChange.add(file);
						mayChange.add(file.replace(/\.[^./]+$/u, '.json'));
					}
				}
				// every page as it must be afterwards: the keys `select` does not name are located too
				const places = checksPlace
					? keyPlacesOf(
							site,
							snapshot,
							[...expected].map(([url, page]) => ({ url, ...page })),
						)
					: [];
				const file = scriptWithSelect(select, read);
				const prepared = await prepare(opened, site, file);
				selectSeedsRun += 1;
				for (const [kind, n] of Object.entries(kinds)) {
					madeWithSelect[kind] = (madeWithSelect[kind] ?? 0) + n;
				}
				assert.ok(
					prepared.kind === 'review' || prepared.kind === 'nochange',
					`${note}\n${prepared.kind}: ${JSON.stringify(prepared.problems ?? prepared.message)}`,
				);
				if (prepared.kind === 'review') {
					madeWithSelect.applied = (madeWithSelect.applied ?? 0) + 1;
					const applied = prepared.apply();
					assert.equal(
						applied.ok,
						true,
						`${note}\nthe core refused: ${JSON.stringify(applied)}`,
					);
				}
				// law 2: what is named is what was read, and nothing else moved
				const after = opened.pages();
				assert.deepEqual(
					after.pages.map((page) => page.url).toSorted(),
					[...expected.keys()].toSorted(),
					note,
				);
				for (const page of after.pages) {
					const want = expected.get(page.url);
					assert.equal(page.virtual, want.virtual, `${note}\n${page.url} virtual`);
					assert.deepEqual(page.meta, want.meta, `${note}\n${page.url} meta`);
				}
				const now = tree(site.root);
				for (const [name, hash] of Object.entries(before)) {
					if (!mayChange.has(name)) {
						assert.equal(now[name], hash, `${note}\n${name} must be as it was`);
					}
				}
				assertWrittenWhereTheConfigSays(site, after, places, note);
				countPlaces(madeWithSelect, places);
				if (places.some((place) => place.where === 'overrides' && place.way !== 'kept')) {
					await assertRefusedWhenPagesOverridesChanges(build, file, note);
					madeWithSelect.refused = (madeWithSelect.refused ?? 0) + 1;
				}
				// law 3
				const again = await prepare(opened, site, file);
				assert.equal(
					again.kind,
					'nochange',
					`${note}\nreturned again it is ${again.kind}: ${JSON.stringify(again.summary?.changes ?? again.problems ?? again.message)}`,
				);
				// and what is on disk is what a new editor reads
				const fresh = open(site);
				try {
					for (const page of fresh.pages().pages) {
						assert.deepEqual(
							page.meta,
							expected.get(page.url).meta,
							`${note}\n${page.url}`,
						);
					}
				} finally {
					fresh.close();
				}
			} finally {
				opened.close();
				rmSync(site.root, { recursive: true, force: true });
			}
		});
	}

	test(`the seeds with select made every kind of change, in numbers that mean something${label}`, (t) => {
		if (selectSeedsRun !== SEEDS.length) {
			t.skip('the seeds were not all run');
			return;
		}
		for (const kind of [
			'applied',
			'somePagesOnly',
			'someKeysOnly',
			'keyChanged',
			'keyAdded',
			'keyDeleted',
			'virtualNamedFlipped',
			'virtualNamedKept',
			'virtualNotNamed',
			// the paths `select` does not reach in numbers are fixed cases below
			...(checksPlace
				? [
						'key entryAdded',
						'key intoEntry',
						'kept in inFile',
						'kept in overrides',
						'kept in sidecar',
						'refused',
					]
				: []),
		]) {
			assert.ok(
				(madeWithSelect[kind] ?? 0) >= 5,
				`${kind}: ${madeWithSelect[kind] ?? 0} in ${SEEDS.length} seeds`,
			);
		}
	});
}

for (const setting of SETTINGS) {
	testSeedsWithSelect(setting);
}

test('law 4: a script that fails leaves every byte as it was, whichever way it fails', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const before = tree(site.root);
		for (const [body, kind] of [
			[
				'export default { read: async () => { throw new Error("no sheet"); } };',
				'failed',
			],
			['export default { read: async () => { process.exit(0); } };', 'failed'],
			['export default { read: async () => ({ url: "/x/" }) };', 'failed'],
			['export default { read: async () => {} };', 'failed'],
			['export default { read: async () => null };', 'failed'],
			['export default 5;', 'failed'],
			[
				'export default { read: async () => [{ url: "/x/" }, { url: "no-slash" }] };',
				'invalid',
			],
		]) {
			const file = path.join(scriptsDir, `fail-${scriptCount++}.mjs`);
			writeFileSync(file, body);
			const prepared = await prepare(opened, site, file);
			assert.equal(prepared.kind, kind, body);
			assert.deepEqual(tree(site.root), before);
		}
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('law 4: a file that changes after the script was given the pages makes the whole sync refuse, and nothing is written', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const snapshot = opened.pages();
		const rows = given(snapshot).map((page) =>
			page.url === '/about/'
				? { ...page, url: '/about-moved/' }
				: page.url === '/service/'
					? { ...page, meta: { title: 'Changed' } }
					: page,
		);
		const prepared = await prepare(opened, site, scriptReturning(site, rows));
		assert.equal(prepared.kind, 'review');
		// a person edits a file meanwhile
		site.write('src/service/index.html', '---\ntitle: Edited meanwhile\n---\n');
		const before = tree(site.root);
		const applied = prepared.apply();
		assert.equal(applied.ok, false);
		assert.equal(applied.code, 'conflict');
		assert.deepEqual(tree(site.root), before);
		// a refused batch does not leave the editor of the screen on pages that are not there
		const again = await prepare(opened, site, scriptReturning(site, rows), {
			refresh: true,
		});
		assert.equal(again.kind, 'review');
		assert.equal(again.apply().ok, true);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('law 4: a batch the core refuses halfway leaves every byte as it was, and the edits before the refused one are not kept', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		// A change of a key that is fine, a page that goes, and a page made at a file that is not a
		// page (a sidecar): the difference cannot see that last one is wrong, and the core finds it
		// while the batch is made.
		const rows = [
			...given(opened.pages())
				.filter((page) => page.url !== '/service/')
				.map((page) =>
					page.url === '/about/'
						? { ...page, meta: { ...page.meta, title: 'Changed' } }
						: page,
				),
			{ url: '/new/', virtual: false, inputPath: 'index.json' },
		];
		const before = tree(site.root);
		const prepared = await prepare(opened, site, scriptReturning(site, rows));
		assert.equal(
			prepared.kind,
			'review',
			JSON.stringify(prepared.problems ?? prepared.message),
		);
		const applied = prepared.apply();
		assert.equal(
			applied.ok,
			false,
			'the core must refuse a page made at the file of a sidecar',
		);
		assert.deepEqual(tree(site.root), before);
		// the editor still has the pages it had
		assert.ok(opened.pages().pages.some((page) => page.url === '/service/'));
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('law 4: a file that is changed after the script was given the pages makes the sync refuse, whichever file it is', async () => {
	const variants = {
		'the sidecar of a page whose key is changed': (site) =>
			site.write('src/index.json', '{ "order": 99 }\n'),
		'pages.overrides, which a page that goes has an entry in or may have': (site) =>
			site.write('pages.overrides.json', `${site.read('pages.overrides.json')}\n`),
		'the file of a page that goes': (site) =>
			site.write(
				'src/service/index.html',
				'---\ntitle: Meanwhile\n---\n<p>meanwhile</p>\n',
			),
		'the file of a page whose key is changed': (site) =>
			site.write('src/about/index.html', '---\ntitle: Meanwhile\n---\n<p>about</p>\n'),
	};
	for (const [name, change] of Object.entries(variants)) {
		const site = makeSite();
		const opened = open(site);
		try {
			const rows = [
				...given(opened.pages())
					.filter((page) => page.url !== '/service/')
					.map((page) =>
						page.url === '/' || page.url === '/about/'
							? { ...page, meta: { ...page.meta, title: 'Changed' } }
							: page,
					),
				{ url: '/fresh/', virtual: false, inputPath: 'fresh/index.html' },
			];
			const prepared = await prepare(opened, site, scriptReturning(site, rows));
			assert.equal(prepared.kind, 'review', name);
			change(site);
			const before = tree(site.root);
			const applied = prepared.apply();
			assert.equal(applied.ok, false, name);
			assert.equal(applied.code, 'conflict', name);
			assert.deepEqual(tree(site.root), before, name);
		} finally {
			opened.close();
			rmSync(site.root, { recursive: true, force: true });
		}
	}
	// a file that appears where a page is to be made is not written over
	const site = makeSite();
	const opened = open(site);
	try {
		const rows = [
			...given(opened.pages()),
			{ url: '/fresh/', virtual: false, inputPath: 'fresh/index.html' },
		];
		const prepared = await prepare(opened, site, scriptReturning(site, rows));
		assert.equal(prepared.kind, 'review');
		site.write('src/fresh/index.html', 'written meanwhile\n');
		const before = tree(site.root);
		assert.equal(prepared.apply().ok, false);
		assert.deepEqual(tree(site.root), before);
		assert.equal(site.read('src/fresh/index.html'), 'written meanwhile\n');
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('two pages that trade urls trade their files, the pairs of url and file are the same afterwards, and the same rows trade them again', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const pairs = () =>
			opened
				.pages()
				.pages.map(
					(page) =>
						`${page.url} ${page.inputPath === null ? '-' : path.relative(opened.pages().inputDir, page.inputPath)}`,
				)
				.toSorted();
		const before = pairs();
		const snapshot = opened.pages();
		const about = snapshot.pages.find((p) => p.url === '/about/');
		const service = snapshot.pages.find((p) => p.url === '/service/');
		const relative = (page) => path.relative(snapshot.inputDir, page.inputPath);
		const rows = given(snapshot).map((entry) =>
			entry.url === '/about/'
				? { url: '/service/', inputPath: relative(about) }
				: entry.url === '/service/'
					? { url: '/about/', inputPath: relative(service) }
					: entry,
		);
		const file = scriptReturning(site, rows);
		const first = await prepare(opened, site, file);
		assert.equal(first.kind, 'review');
		assert.equal(first.apply().ok, true);
		// the contents were traded, and the list of pairs is what it was
		assert.ok(site.read('src/about/index.html').includes('<p>service</p>'));
		assert.ok(site.read('src/service/index.html').includes('<p>about</p>'));
		assert.deepEqual(pairs(), before);
		// the rows name the pairs the pages had before the trade, so they trade the pages again
		const again = await prepare(opened, site, file);
		assert.equal(again.kind, 'review');
		assert.deepEqual(again.summary.counts.movedUrl, 2);
		assert.equal(again.apply().ok, true);
		assert.ok(site.read('src/about/index.html').includes('<p>about</p>'));
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('law 5: values and keys written as the worst text they can be are read back as they were written', async () => {
	const keys = [
		'plain',
		'two words',
		'quote"d',
		"it's",
		'back`tick',
		'${key}',
		'*/',
		'a.b',
		'a-b',
		'日本語',
		'---',
		'constructor',
		'toString',
		'-dash',
		'?question',
		':colon',
		'&amp',
		'*star',
		'1',
		'0x1f',
		'null',
	];
	const site = makeSite();
	const opened = open(site);
	try {
		// every kind of source: the front matter, a module, a sidecar, and pages.overrides
		const tsx = opened.pages().pages.find((p) => p.extension === '.tsx').url;
		const targets = ['/about/', tsx, '/', '/ext/'];
		for (const target of targets) {
			const fresh = opened.pages();
			const page = fresh.pages.find((p) => p.url === target);
			assert.ok(page, target);
			// every value goes to every key, a round at a time
			for (let round = 0; round < HOSTILE_VALUES.length; round += 1) {
				const now = opened.pages().pages.find((p) => p.url === target);
				const meta = { ...now.meta };
				for (const [i, key] of keys.entries()) {
					meta[key] = HOSTILE_VALUES[(i + round) % HOSTILE_VALUES.length];
				}
				const rows = given(opened.pages()).map((entry) =>
					entry.url === target ? { ...entry, meta } : entry,
				);
				const prepared = await prepare(opened, site, scriptReturning(site, rows));
				assert.equal(
					prepared.kind === 'nochange' || prepared.kind === 'review',
					true,
					`${target} round ${round}: ${prepared.kind} ${JSON.stringify(prepared.problems ?? prepared.message)}`,
				);
				if (prepared.kind === 'review') {
					const applied = prepared.apply();
					assert.equal(
						applied.ok,
						true,
						`${target} round ${round}: ${JSON.stringify(applied)}`,
					);
				}
				const read = open(site);
				try {
					assert.deepEqual(
						read.pages().pages.find((p) => p.url === target).meta,
						meta,
						`${target} round ${round}`,
					);
				} finally {
					read.close();
				}
			}
		}
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('law 5: the key __proto__ is written as a key in a front matter and in pages.overrides, and refused in a module, with nothing written', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const tsx = opened.pages().pages.find((p) => p.extension === '.tsx').url;
		// what each kind of source does with it: an object literal of a module cannot have the key
		// (it sets the prototype), a front matter and an entry of pages.overrides can
		const written = new Set(['/about/', '/ext/']);
		for (const target of ['/about/', tsx, '/ext/']) {
			const fresh = opened.pages();
			const page = fresh.pages.find((p) => p.url === target);
			const meta = JSON.parse(
				`{${[
					...Object.entries(page.meta).map(
						([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`,
					),
					'"__proto__":{"polluted":true}',
				].join(',')}}`,
			);
			const rows = given(fresh).map((entry) =>
				entry.url === target ? { ...entry, meta } : entry,
			);
			const file = path.join(scriptsDir, `proto-${scriptCount++}.mjs`);
			writeFileSync(
				file,
				`export default { read: async () => JSON.parse(${JSON.stringify(JSON.stringify(rows))}) };`,
			);
			const before = tree(site.root);
			const prepared = await prepare(opened, site, file);
			assert.equal(prepared.kind, 'review', target);
			const applied = prepared.apply();
			if (written.has(target)) {
				assert.equal(applied.ok, true, `${target}: ${JSON.stringify(applied)}`);
				const read = open(site);
				try {
					const back = read.pages().pages.find((p) => p.url === target).meta;
					assert.equal(Object.getPrototypeOf(back), Object.prototype);
					assert.deepEqual(Object.keys(back).toSorted(), Object.keys(meta).toSorted());
					assert.deepEqual(structuredClone(back.__proto__), { polluted: true });
				} finally {
					read.close();
				}
			} else {
				assert.equal(applied.ok, false, target);
				assert.match(applied.message, /__proto__/u);
				assert.deepEqual(tree(site.root), before);
			}
		}
		assert.equal({}.polluted, undefined);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('law 5: a key of a module that is spelled with an escape is the character it spells, read and written', async () => {
	const site = makeSite();
	mkdirSync(path.join(site.root, 'src/esc'), { recursive: true });
	const file = path.join(site.root, 'src/esc/page.tsx');
	// as the module has it when it runs: the keys `title` and `a` (the later `a` wins)
	writeFileSync(
		file,
		String.raw`export const m\u0065ta = { t\u0069tle: 'X', a: 1, \u0061: 2 };
export default () => null;
`,
	);
	const opened = open(site);
	try {
		const url = opened
			.pages()
			.pages.find((p) => p.inputPath.endsWith('esc/page.tsx')).url;
		assert.deepEqual(opened.pages().pages.find((p) => p.url === url).meta, {
			title: 'X',
			a: 2,
		});
		// a value is written to the member that the key names, and no key is added
		const rows = given(opened.pages()).map((entry) =>
			entry.url === url ? { ...entry, meta: { ...entry.meta, title: 'Y' } } : entry,
		);
		const prepared = await prepare(opened, site, scriptReturning(site, rows));
		assert.equal(prepared.kind, 'review');
		const applied = prepared.apply();
		assert.equal(applied.ok, true, JSON.stringify(applied));
		assert.equal(
			readFileSync(file, 'utf8'),
			String.raw`export const m\u0065ta = { t\u0069tle: 'Y', a: 1, \u0061: 2 };
export default () => null;
`,
		);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

/**
 * Whether a refusal says which character a name cannot have, as `has the character \n,`.
 * The refusal is JSON, so what it says is compared as JSON text.
 * @param {object} refused - What `apply()` returned
 * @param {string} shown - The character, as the message shows it
 */
const namesTheCharacter = (refused, shown) =>
	JSON.stringify(refused).includes(
		JSON.stringify(`has the character ${shown},`).slice(1, -1),
	);

test('a page is not made at a url with a character that a name cannot have, and nothing is written', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		// each character, and how the message shows it (`\u{202e}`: right-to-left override)
		const characters = [
			['\\', '\\\\'],
			['\n', '\\n'],
			['\t', '\\t'],
			['\u007F', '\\u{7f}'],
			['\u0085', '\\u{85}'],
			['\u202E', '\\u{202e}'],
			['\u200B', '\\u{200b}'],
			['\0', '\\u{0}'],
		];
		for (const [character, shown] of characters) {
			// a row that says a url and no file: a page that is to get the file its url names
			const rows = [
				...given(opened.pages()),
				{ url: `/x${character}y.html`, virtual: false, meta: { title: 'X' } },
			];
			const before = tree(site.root);
			const prepared = await prepare(opened, site, scriptReturning(site, rows));
			assert.equal(prepared.kind, 'review', shown);
			const refused = prepared.apply();
			assert.equal(refused.ok, false, shown);
			assert.ok(
				namesTheCharacter(refused, shown),
				`${shown}: ${JSON.stringify(refused)}`,
			);
			assert.ok(!JSON.stringify(refused).includes('already exists'), shown);
			assert.deepEqual(tree(site.root), before, shown);
		}
		// a name that has the ideographic space is made
		const rows = [
			...given(opened.pages()),
			{ url: '/x\u3000y.html', virtual: false, meta: { title: 'X' } },
		];
		const prepared = await prepare(opened, site, scriptReturning(site, rows));
		assert.equal(prepared.kind, 'review');
		const applied = prepared.apply();
		assert.equal(applied.ok, true, JSON.stringify(applied));
		assert.ok(site.read('src/x\u3000y.html').includes('title: X'));
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('a page is not moved, given a file or added virtual at a name with a character that a name cannot have, and nothing is written', async () => {
	// (the characters are made from their code points, so that they are seen in the source)
	const rtlOverride = String.fromCodePoint(0x20_2e);
	const zeroWidthSpace = String.fromCodePoint(0x20_0b);
	// the url of the page `/keyed/` is decided by a key, so a file that moves keeps its url, and
	// a row that says another `inputPath` is a move of the file (for a page whose url the place
	// decides, it is the url that moves the file)
	const site = makeSite({ pages: { outputPathField: 'slug' } });
	site.write('src/keyed.html', '---\ntitle: Keyed\nslug: /keyed/\n---\n<p>k</p>\n');
	const opened = open(site);
	try {
		const change = (url, update) => (entry) =>
			entry.url === url ? { ...entry, ...update } : entry;
		const cases = [
			{
				// the url of a page is changed
				name: 'moveUrl',
				rows: (rows) => rows.map(change('/service/', { url: `/service${rtlOverride}/` })),
				shown: '\\u{202e}',
			},
			{
				// the file of a page is moved
				name: 'movePath',
				rows: (rows) =>
					rows.map(
						change('/keyed/', { inputPath: `keyed/x${zeroWidthSpace}index.html` }),
					),
				shown: '\\u{200b}',
			},
			{
				// a page without a file is given one
				name: 'materialize',
				rows: (rows) =>
					rows.map(
						change('/ext/', {
							virtual: false,
							inputPath: `ext/e${zeroWidthSpace}x.html`,
						}),
					),
				shown: '\\u{200b}',
			},
			{
				// a page without a file is added
				name: 'create',
				rows: (rows) => [...rows, { url: `/v${rtlOverride}.html`, virtual: true }],
				shown: '\\u{202e}',
			},
		];
		for (const { name, rows, shown } of cases) {
			const before = tree(site.root);
			const prepared = await prepare(
				opened,
				site,
				scriptReturning(site, rows(given(opened.pages()))),
			);
			assert.equal(prepared.kind, 'review', name);
			const refused = prepared.apply();
			assert.equal(refused.ok, false, name);
			assert.ok(namesTheCharacter(refused, shown), `${name}: ${JSON.stringify(refused)}`);
			assert.deepEqual(tree(site.root), before, name);
		}
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('a page that has such a character in its name already is read as it is, and edited like any page', async () => {
	const site = makeSite();
	site.write('src/odd\u200Bname.html', '---\ntitle: Odd\n---\n<p>odd</p>\n');
	const opened = open(site);
	try {
		const unchanged = await prepare(
			opened,
			site,
			scriptReturning(site, given(opened.pages())),
		);
		assert.equal(unchanged.kind, 'nochange');
		const rows = given(opened.pages()).map((entry) =>
			entry.url.includes('\u200B')
				? { ...entry, meta: { ...entry.meta, title: 'Changed' } }
				: entry,
		);
		const prepared = await prepare(opened, site, scriptReturning(site, rows));
		assert.equal(prepared.kind, 'review');
		const applied = prepared.apply();
		assert.equal(applied.ok, true, JSON.stringify(applied));
		assert.ok(site.read('src/odd\u200Bname.html').includes('title: Changed'));
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('law 5: a value that has a __proto__ key inside is written to a front matter and refused by a module, with nothing written', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const tsx = opened.pages().pages.find((p) => p.extension === '.tsx').url;
		const inside = JSON.parse(
			'{"a":{"__proto__":{"polluted":true}},"list":[{"__proto__":1}]}',
		);
		for (const target of ['/about/', tsx]) {
			const fresh = opened.pages();
			const rows = given(fresh).map((entry) =>
				entry.url === target ? { ...entry, meta: { ...entry.meta, inside } } : entry,
			);
			const before = tree(site.root);
			// the rows are parsed by the script: as the source of an object literal, a `__proto__`
			// key would set a prototype and be gone before the sync sees it
			const file = path.join(scriptsDir, `proto-inside-${scriptCount++}.mjs`);
			writeFileSync(
				file,
				`export default { read: async () => JSON.parse(${JSON.stringify(JSON.stringify(rows))}) };`,
			);
			const prepared = await prepare(opened, site, file);
			assert.equal(prepared.kind, 'review', target);
			const applied = prepared.apply();
			if (target === '/about/') {
				assert.equal(applied.ok, true, JSON.stringify(applied));
				const read = open(site);
				try {
					const back = read.pages().pages.find((p) => p.url === target).meta.inside;
					assert.equal(Object.getPrototypeOf(back.a), Object.prototype);
					assert.deepEqual(structuredClone(back.a.__proto__), { polluted: true });
				} finally {
					read.close();
				}
			} else {
				assert.equal(applied.ok, false, target);
				assert.match(JSON.stringify(applied), /__proto__/u);
				assert.deepEqual(tree(site.root), before, target);
			}
		}
		assert.equal({}.polluted, undefined);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('a page whose url a key decides moves its file and keeps its url, and returned again changes nothing', async () => {
	const site = makeSite({ pages: { outputPathField: 'slug' } });
	site.write('src/keyed.html', '---\ntitle: Keyed\nslug: /keyed/\n---\n<p>k</p>\n');
	const opened = open(site);
	try {
		const snapshot = opened.pages();
		const keyed = snapshot.pages.find((p) => p.url === '/keyed/');
		assert.ok(keyed);
		assert.equal(snapshot.outputPathField, 'slug');
		const rows = given(snapshot).map((entry) =>
			entry.url === '/keyed/' ? { ...entry, inputPath: 'moved/keyed.html' } : entry,
		);
		const file = scriptReturning(site, rows);
		const prepared = await prepare(opened, site, file);
		assert.equal(prepared.kind, 'review');
		assert.deepEqual(
			prepared.summary.changes.map((c) => c.kind),
			['movedFile'],
		);
		assert.equal(prepared.apply().ok, true);
		// the slug goes with the file, and is the same
		const after = opened.pages().pages.find((p) => p.url === '/keyed/');
		assert.ok(after, 'the url is kept');
		assert.equal(path.relative(snapshot.inputDir, after.inputPath), 'moved/keyed.html');
		assert.ok(site.read('src/moved/keyed.html').includes('slug: /keyed/'));
		const last = await prepare(opened, site, file);
		assert.equal(last.kind, 'nochange');
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('order is a key like the others: the numbers a script returns place the pages, and the same rows returned again change nothing', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const snapshot = opened.pages();
		const numbers = { '/service/': -2, '/about/': '5' };
		const rows = given(snapshot).map((entry) =>
			entry.url in numbers
				? { ...entry, meta: { ...entry.meta, order: numbers[entry.url] } }
				: entry,
		);
		const file = scriptReturning(site, rows);
		const prepared = await prepare(opened, site, file);
		assert.equal(prepared.kind, 'review');
		assert.equal(prepared.apply().ok, true);
		const urls = opened.pages().pages.map((page) => page.url);
		// a number below 0 goes before the pages that have none, a number above 0 after them, and
		// the pages below a page go with it
		assert.equal(urls[0], '/');
		assert.equal(urls[1], '/service/');
		assert.equal(urls.at(-2), '/about/');
		assert.equal(urls.at(-1), '/about/history.html');
		// the number is written in the file the page is, and the page is what it was in the rest
		assert.ok(site.read('src/service/index.html').includes('order: -2'));
		assert.ok(site.read('src/about/index.html').includes('order: "5"'));
		const again = await prepare(opened, site, file);
		assert.equal(again.kind, 'nochange');
		// the order of the rows returned does not place a page
		const reversed = await prepare(
			opened,
			site,
			scriptReturning(site, given(opened.pages()).toReversed()),
		);
		assert.equal(reversed.kind, 'nochange');
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('order is deleted like any key: rows without it take it away, and the pages go back among the others', async () => {
	const site = makeSite();
	const opened = open(site);
	try {
		const place = async (numbers) => {
			const rows = given(opened.pages()).map((entry) =>
				entry.url in numbers
					? { ...entry, meta: { ...entry.meta, order: numbers[entry.url] } }
					: entry,
			);
			const prepared = await prepare(opened, site, scriptReturning(site, rows));
			assert.equal(prepared.kind, 'review');
			assert.equal(prepared.apply().ok, true);
		};
		await place({ '/service/': -2 });
		assert.equal(opened.pages().pages[1].url, '/service/');
		// the rows come back without the key: it goes from the file
		const without = given(opened.pages()).map((entry) => ({
			...entry,
			meta: Object.fromEntries(
				Object.entries(entry.meta).filter(([key]) => key !== 'order'),
			),
		}));
		const prepared = await prepare(opened, site, scriptReturning(site, without));
		assert.equal(prepared.kind, 'review');
		assert.equal(prepared.apply().ok, true);
		assert.ok(!site.read('src/service/index.html').includes('order'));
		const urls = opened.pages().pages.map((page) => page.url);
		assert.notEqual(urls[1], '/service/');
		// a number that is the same number written as a text is another value (as `1` and `"1"`
		// are), and is written; the place is the same
		const numbers = given(opened.pages()).map((entry) =>
			entry.url === '/service/' ? { ...entry, meta: { ...entry.meta, order: 3 } } : entry,
		);
		await prepare(opened, site, scriptReturning(site, numbers)).then((p) => p.apply());
		const before = opened.pages().pages.map((page) => page.url);
		const texts = given(opened.pages()).map((entry) =>
			entry.url === '/service/'
				? { ...entry, meta: { ...entry.meta, order: '3' } }
				: entry,
		);
		const spelled = await prepare(opened, site, scriptReturning(site, texts));
		assert.equal(spelled.kind, 'review');
		assert.equal(spelled.apply().ok, true);
		assert.deepEqual(
			opened.pages().pages.map((page) => page.url),
			before,
		);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('a new key that the config sends to pages.overrides is written in the entry of the page, and the same rows returned again change nothing', async () => {
	const site = makeSite({ ui: { keys: { rank: { newKeyOrigin: 'overrides' } } } });
	const opened = open(site);
	try {
		const snapshot = opened.pages();
		// what a sync needs to know to tell the files it writes
		assert.deepEqual(snapshot.newKeysInOverrides, ['rank']);
		assert.deepEqual(
			snapshot.pages.find((page) => page.url === '/about/').overridesKeys,
			['navHidden'],
		);
		assert.equal(
			snapshot.pages.find((page) => page.url === '/service/').overridesKeys,
			undefined,
		);
		const before = site.read('src/service/index.html');
		const rows = given(snapshot).map((entry) =>
			entry.url === '/service/' || entry.url === '/about/'
				? { ...entry, meta: { ...entry.meta, rank: 3 } }
				: entry,
		);
		const file = scriptReturning(site, rows);
		const prepared = await prepare(opened, site, file);
		assert.equal(prepared.kind, 'review');
		assert.equal(prepared.apply().ok, true);
		// the page file is as it was, and the key is in the entry of the page (added for /service/)
		assert.equal(site.read('src/service/index.html'), before);
		const overrides = JSON.parse(site.read('pages.overrides.json'));
		const entry = (url) => overrides.pages.find((e) => e.url === url);
		assert.equal(entry('/service/').meta.rank, 3);
		assert.equal(entry('/service/').virtual, undefined);
		assert.deepEqual(entry('/about/').meta, { navHidden: false, rank: 3 });
		const again = await prepare(opened, site, file);
		assert.equal(again.kind, 'nochange');
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('a sync that only adds a key to pages.overrides is refused when that file changes meanwhile', async () => {
	const build = () => makeSite({ ui: { keys: { rank: { newKeyOrigin: 'overrides' } } } });
	const site = build();
	const opened = open(site);
	try {
		const rows = opened
			.pages()
			.pages.map((page) =>
				page.url === '/service/'
					? { url: page.url, meta: { ...page.meta, rank: 3 } }
					: { url: page.url },
			);
		await assertRefusedWhenPagesOverridesChanges(
			build,
			scriptReturning(site, rows),
			'rank of /service/',
		);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('with select, a virtual page given its file and a page with a file take new keys in both places', async () => {
	const site = makeSiteWithKeysInOverrides();
	const opened = open(site);
	try {
		const select = [
			{ url: '/ext/', virtual: true, meta: { added0: '', added2: '' } },
			{ url: '/service/', meta: { added1: '', added2: '' } },
		];
		const read = [
			{ url: '/ext/', virtual: false, meta: { added0: 1, added2: 2 } },
			{ url: '/service/', meta: { added1: 3, added2: 4 } },
		];
		const places = keyPlacesOf(site, opened.pages(), read);
		assert.deepEqual(
			places.map((place) => `${place.way} ${place.where}`),
			[
				'materialized overrides',
				'materialized inFile',
				'intoEntry overrides',
				'intoEntry inFile',
			],
		);
		const file = scriptWithSelect(select, read);
		const prepared = await prepare(opened, site, file);
		assert.equal(prepared.kind, 'review');
		assert.equal(prepared.apply().ok, true);
		assertWrittenWhereTheConfigSays(site, opened.pages(), places, 'select');
		const again = await prepare(opened, site, file);
		assert.equal(again.kind, 'nochange');
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

/**
 * Makes the site a git repository with everything committed, and then changes pages.overrides
 * without committing, so that git cannot bring back what a sync writes in it.
 * @param site - The site
 */
function commitAndLeavePagesOverridesDirty(site) {
	const git = (...args) =>
		execFileSync(
			'git',
			['-c', 'user.name=check', '-c', 'user.email=check@example.test', ...args],
			{ cwd: site.root, stdio: 'ignore' },
		);
	git('init', '-q');
	writeFileSync(path.join(site.root, '.gitignore'), '.cache\nout\n');
	git('add', '-A');
	git('commit', '-q', '-m', 'site');
	site.write('pages.overrides.json', `${site.read('pages.overrides.json')}\n`);
}

test('the files a sync writes through a key that goes to pages.overrides are the ones git is asked about', async () => {
	const site = makeSite({ ui: { keys: { rank: { newKeyOrigin: 'overrides' } } } });
	commitAndLeavePagesOverridesDirty(site);
	const opened = open(site);
	try {
		const rows = (key) =>
			given(opened.pages()).map((entry) =>
				entry.url === '/service/'
					? { ...entry, meta: { ...entry.meta, [key]: 3 } }
					: entry,
			);
		// a key that goes to pages.overrides: it is written, and it has changes git does not hold
		const sent = await prepare(opened, site, scriptReturning(site, rows('rank')));
		assert.equal(sent.kind, 'review');
		assert.deepEqual(sent.summary.unsaved, ['../pages.overrides.json']);
		// a key that goes in the file of the page: pages.overrides is not written, so it is not asked
		const kept = await prepare(opened, site, scriptReturning(site, rows('other')));
		assert.equal(kept.kind, 'review');
		assert.deepEqual(kept.summary.unsaved, []);
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('a page that has an entry in pages.overrides takes the entry when it goes, and git is asked about the file', async () => {
	const site = makeSite();
	commitAndLeavePagesOverridesDirty(site);
	const opened = open(site);
	try {
		// /about/ has an entry (its key navHidden), /service/ has none
		const without = (url) => given(opened.pages()).filter((entry) => entry.url !== url);
		const entered = await prepare(
			opened,
			site,
			scriptReturning(site, without('/about/')),
		);
		assert.equal(entered.kind, 'review');
		assert.ok(entered.summary.unsaved.includes('../pages.overrides.json'));
		const plain = await prepare(
			opened,
			site,
			scriptReturning(site, without('/service/')),
		);
		assert.equal(plain.kind, 'review');
		assert.ok(!plain.summary.unsaved.includes('../pages.overrides.json'));
	} finally {
		opened.close();
		rmSync(site.root, { recursive: true, force: true });
	}
});

test('kamado sync --out writes every change to the file before it refuses what it cannot ask, and writes none when nothing differs', () => {
	const site = makeSite();
	try {
		// every page as it is, and one with a key that it has not
		const opened = open(site);
		// (by url: a script gives the paths of files relative to dir.input, which a page need not)
		const rows = opened.pages().pages.map((page) => ({
			url: page.url,
			...(page.virtual ? { virtual: true } : {}),
			meta: page.url === '/service/' ? { ...page.meta, order: 3 } : page.meta,
		}));
		opened.close();
		const file = scriptReturning(site, rows);
		const cli = path.join(dist, 'cli.js');
		const run = (...args) =>
			spawnSync(process.execPath, [cli, 'sync', file, ...args], {
				cwd: site.root,
				encoding: 'utf8',
			});
		// not a terminal, and not told yes: nothing is applied, and the list is in the file
		const refused = run('--out', 'maps/changes.txt');
		assert.equal(refused.status, 1, refused.stderr);
		assert.match(refused.stderr, /Wrote maps\/changes\.txt \(\d+ changes?\)/u);
		assert.match(refused.stderr, /this is not a terminal to confirm them on/u);
		const written = site.read('maps/changes.txt');
		assert.match(written, /^\d+ changes?:/u);
		assert.match(written, /^\* \/service\/ order: 3$/mu);
		// told yes: it applies, and writes the same list
		const applied = run('--yes', '--out', 'again.txt');
		assert.equal(applied.status, 0, applied.stderr);
		assert.equal(site.read('again.txt'), written);
		// nothing differs now: nothing is written
		const none = run('--yes', '--out', 'none.txt');
		assert.equal(none.status, 0, none.stderr);
		assert.equal(existsSync(path.join(site.root, 'none.txt')), false);
	} finally {
		rmSync(site.root, { recursive: true, force: true });
	}
});
