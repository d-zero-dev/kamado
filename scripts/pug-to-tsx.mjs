/* oxlint-disable typescript/no-unused-vars, unicorn/prefer-single-call, unicorn/no-lonely-if -- a migration helper to be read and changed per project, not a library */
/**
 * A first pass of Pug to TSX for a migration to kamado v3 (docs/v3/MIGRATION.md).
 *
 * ```sh
 * node scripts/pug-to-tsx.mjs <project> <out> [libs dir, default <project>/__assets/_libs] [--pretty] [--pages=<dir>] [--skip=<text>]... [--include-comment=<root>] [--copy=<path>]...
 * ```
 *
 * An `include` of a file that is not Pug is written with `html()`: a `.html`, `.htm` or
 * `.txt` right in the data directory reads its value of `props.data`. For any other, `--include-comment=<root>`
 * (given once; from the project, `.` for the project itself) writes
 * `<!-- @include(/<path from root>) -->` for a file under `<root>`, which the
 * `includeComment` preset of `html.includes` with the same root reads at each build.
 * `--copy=<path>` (a file or a directory that exists, from the project, repeatable) copies
 * a file in as it is on the day of the conversion, with a `warning:`, and wins over the
 * root. The last line of the output counts the files copied in. A run fails and writes
 * nothing when an include of such a file is neither: a copy would not follow a later edit
 * of the file. It fails too when the file does not exist, and when the `@include` would be
 * in an element whose content is read as text (`script`, `style`, `title`, `textarea`,
 * `xmp`, or a tag whose name the build decides; also between lines of HTML such as
 * `| <script>` or a conditional comment), where a build does not expand it, and for
 * an include with a filter (`include:markdown`), which is not applied.
 *
 * `--pretty` writes out the white space that Pug's `pretty` puts between tags
 * (a line break before a tag that is not inline and before the closing tag of
 * one with a block inside). Most of those lines are redundant:
 * `scripts/prune-jsx-newlines.mjs` removes the ones that do not change the output.
 *
 * `extends` / `block` become a layout component with a `slots` prop (`block append` /
 * `prepend` are not converted). A page calls the mixins of its layout, and of what that
 * includes, which are imported from the file that defines each. Pages are written in the
 * order of the template (`<html static>`). `--pages=<dir>` names the directory (default
 * `htdocs`) whose files are pages: a failure there fails the run, and a page without
 * `<html>` is a fragment (`kdStatic`). `--skip=<text>` leaves out the files whose path
 * contains the text (repeatable).
 *
 * Converts every `.pug` under `<project>/__assets` to a component (`.tsx`, same
 * paths under `<out>/__assets`). `include` becomes a component that receives the
 * props of the file that includes it and the variables in scope; `each` and `if` become
 * `map` (over `_eachOf()`, which loops over an array by index and over an object by
 * key as Pug does, and is written in the file that needs it) and `&&` / `?:`; `case`
 * becomes a `switch` in a function; `pkg.production.*` becomes `site.*` and `filters.date`
 * `formatDate`; a `//` comment becomes an HTML comment as in Pug, while a `//-` comment
 * and the doctype are dropped. A mixin becomes a component, one
 * defined inside a tag, a block or another mixin too. That one, and one at the top of a
 * file that extends a layout, is exported only when another module calls it (or when a
 * variant of it is written: `Pre` for a call in a `pre`, `InText` for one in an element
 * whose content is text, such as a `script`). The arguments of a mixin are props, passed
 * under `_arg<n>` where a mixin that it calls reads the same name of the template
 * (`separatedParams`). What Pug writes for a list or an object in `class=` and `style=`, and
 * the escaped values of a text element, come from helpers that are written in the file that
 * needs them (`_classes()`, `_style()`, `_escape()`), and so do an object in a `data-*`
 * attribute (`_json()`) and an attribute that is not escaped (`href!=`, `_raw()`). What it cannot express it stops on (`while`, `&attributes`, a name read
 * outside of the `if` that declares it; MIGRATION.md 3.4 has the list): fix the source or
 * the output by hand. A file that refers to one that was not converted is not converted
 * either. It needs the pug packages of the project
 * (`pug-lexer`, `pug-parser`, `acorn`), a build of kamado, and the `typescript` of the
 * clone (`yarn install`), whose parser reads the TSX it writes.
 *
 * The output is written to pass the type check of `@d-zero/tsconfig` (strictest) with
 * `@types/react`: the attributes are spelt as React spells them (`dateTime`, `srcSet`),
 * the parameters of the arrow functions of the Pug code are typed `any`, an import that
 * nothing uses is left out, and `<out>/__assets/kamado-jsx.d.ts` declares Invoker Commands
 * (`command`, `commandfor`). `<html static>` is typed by `kamado/jsx`. The helpers that
 * do this are in `pug-to-tsx-types.mjs`.
 *
 * An attribute name that the runtime does not write (`@click`, an emoji) is printed as
 * `warning: <file>: ...` after the count of files; the page would lose the attribute.
 *
 * A sidecar `.json` (a JSON with a page of its name, `.pug` `.html` `.tsx` or `.jsx`, next to
 * it) and the front matter of an `.html` under `<project>/__assets` that name a
 * `.pug` in `layout` are written to `<out>` with the name as a layout has it (no extension),
 * and printed as `layout rewritten: <file>`; the files in the project are not touched. A
 * `warning:` follows a name that no converted file ends with (the copy is written), and a `.json`
 * that is not valid JSON or has no string for `layout` at the top level (no copy is written).
 *
 * Read the output before using it: the names of the data variables
 * (`data`, `blocks`) follow the files of the data directory (see MIGRATION.md 3.4).
 */
import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import {
	blockText,
	booleanCondition,
	isIdentifierUsed,
	isNumberOrBoolean,
	readNames,
	jsxDeclarations,
	literalKeys,
	omittedBranchesToUndefined,
	orderImports,
	pruneUnusedImports,
	typedExpression,
	typedProgram,
	hiddenComponent,
} from './pug-to-tsx-types.mjs';

const [srcRoot, outArg, libsArg] = process.argv
	.slice(2)
	.filter((a) => !a.startsWith('--'));
// Absolute, as the paths that the imports of a module resolve to are.
const outRoot = outArg && path.resolve(outArg);
const flagValues = (name) =>
	process.argv
		.filter((a) => a.startsWith(`--${name}=`))
		.map((a) => a.slice(name.length + 3));
const PAGES_DIR = flagValues('pages').at(-1) ?? 'htdocs';
const SKIPS = flagValues('skip');
// The `root` of the includeComment preset of the project: an include of a file under it
// becomes an @include, which a build reads each time.
const includeRootFlags = flagValues('include-comment');
const includeRootFlag = includeRootFlags.at(-1);
const INCLUDE_ROOT =
	includeRootFlag === undefined
		? undefined
		: path.resolve(srcRoot ?? '', includeRootFlag);
// What may be copied in, though a later edit of it does not reach the output.
const copyFlags = flagValues('copy');
const COPIES = copyFlags.map((value) => path.resolve(srcRoot ?? '', value));
const isCopy = (abs) =>
	COPIES.some((copy) => abs === copy || abs.startsWith(copy + path.sep));
const inPages = (file) => file.includes(`${path.sep}${PAGES_DIR}${path.sep}`);
if (!srcRoot || !outRoot) {
	console.error(
		'usage: node scripts/pug-to-tsx.mjs <project> <out> [libs dir] [--pretty] [--pages=<dir>] [--skip=<text>]... [--include-comment=<root>] [--copy=<path>]...',
	);
	process.exit(1);
}
// A flag that takes a value is written with `=`: without it, the value would be read as
// the libs directory, and the flag ignored.
for (const name of ['pages', 'skip', 'include-comment', 'copy']) {
	if (process.argv.slice(2).includes(`--${name}`)) {
		console.error(`--${name} takes its value after "=" (--${name}=<value>)`);
		process.exit(1);
	}
}
// The build reads every @include from the root of one preset: with a second one, a file
// under it would be left out of the page without a word.
if (includeRootFlags.length > 1) {
	console.error(
		'--include-comment is given more than once: the build reads every @include from one root, so name one directory that is a parent of all of them',
	);
	process.exit(1);
}
for (const [index, copy] of COPIES.entries()) {
	// An empty value would be the project, and allow every copy.
	if (copyFlags[index] === '' || !existsSync(copy)) {
		console.error(
			`--copy=${copyFlags[index]}: name a file or a directory that exists, from the project`,
		);
		process.exit(1);
	}
}
// The root is a directory of the project, or the project itself. An empty value is a
// mistake (an unset variable), not a choice of the project.
const rootFromProject =
	INCLUDE_ROOT === undefined
		? undefined
		: path.relative(path.resolve(srcRoot), INCLUDE_ROOT);
if (
	rootFromProject !== undefined &&
	(includeRootFlag === '' ||
		rootFromProject === '..' ||
		rootFromProject.startsWith(`..${path.sep}`) ||
		path.isAbsolute(rootFromProject) ||
		!existsSync(INCLUDE_ROOT) ||
		!statSync(INCLUDE_ROOT).isDirectory())
) {
	console.error(
		`--include-comment=${includeRootFlag}: name the directory that is the root of the includeComment preset, from the project (for example --include-comment=__assets/_libs)`,
	);
	process.exit(1);
}
const require = createRequire(path.join(path.resolve(srcRoot), 'package.json'));
const acorn = require('acorn');
// The acorn that Pug pulls in (through is-expression) is 7, which reads `ecmaVersion:
// 'latest'` as ES5 and fails on the code of today with a bare syntax error.
if (Number.parseInt(acorn.version, 10) < 8) {
	console.error(
		`acorn ${acorn.version} is too old: the converter needs acorn 8 or later in ${srcRoot} (add it to its devDependencies)`,
	);
	process.exit(1);
}
const lex = require('pug-lexer');
const parse = require('pug-parser');
const libs = libsArg ?? path.join(srcRoot, '__assets', '_libs');
const VOID = new Set(
	'area base br col embed hr img input link meta param source track wbr'.split(' '),
);
// html attribute name (lower case) -> React prop name
const { REACT_PROP_NAMES } = await import('./react-prop-names.mjs');
const { ELEMENT_BOOLEAN_PROPS, PROPS } = await import(
	new URL('../packages/kamado/dist/jsx/attr-table.js', import.meta.url).href
);
if (ELEMENT_BOOLEAN_PROPS === undefined) {
	console.error(
		'packages/kamado/dist is older than the table of attributes (no ELEMENT_BOOLEAN_PROPS): run `yarn build`',
	);
	process.exit(1);
}
const { el } = await import(
	new URL('../packages/kamado/dist/jsx/runtime.js', import.meta.url).href
);
// Whether the runtime writes an attribute of that name. It does not for a name that is not
// an XML Name (`@click`, `[x]`, an emoji), as React does not: asking it keeps this
// from copying its rule.
const writableNames = new Map();
const isWritableName = (name) => {
	if (!writableNames.has(name)) {
		writableNames.set(name, String(el('i', { [name]: '' })) !== '<i></i>');
	}
	return writableNames.get(name);
};
// What `each` loops over in Pug: a value with a numeric `length` by index, any other by key
// (`for in`, as Pug compiles it). It is written in each file that has an `each`, so that the
// output needs nothing of kamado for it.
const EACH_OF = `function _eachOf(source: any): [any, any][] {
	const entries: [any, any][] = [];
	if (typeof source.length === 'number') {
		for (let index = 0; index < source.length; index++) entries.push([source[index], index]);
	} else {
		for (const key in source) entries.push([source[key], key]);
	}
	return entries;
}`;
// A name JSX takes as it is: an identifier, with `-`, and one `:` between two such parts
// (`xlink:href`). `:foo`, `x.y`, `$a` (JSX takes it, an XML Name does not), `@click`, `[x]`
// and an emoji are written in a spread.
const JSX_ATTRIBUTE_NAME = /^[A-Z_][\w-]*(?::[A-Z_][\w-]*)?$/i;
// What `=` and `#{}` of Pug write for a value, for the text of a script or a style, which
// the runtime writes as it is.
const ESCAPE = `function _escape(value: any): string {
	return ('' + (value ?? ''))
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}`;
// What `class=` of Pug writes for a value: the names of an array, however deep, the keys of
// an object whose value is true, and nothing for a value that is false.
const CLASSES = `function _classes(value: any): string {
	if (Array.isArray(value)) {
		return value
			.map((one) => _classes(one))
			.filter(Boolean)
			.join(' ');
	}
	if (value && typeof value === 'object') {
		return Object.keys(value)
			.filter((key) => value[key])
			.join(' ');
	}
	return '' + (value || '');
}`;
// What `style=` of Pug writes for a value: the properties of an object, by the names that it
// has, any other value as it is, and nothing for a value that is false.
const STYLE = `function _style(value: any): string {
	if (value && typeof value === 'object') {
		return Object.keys(value)
			.map((key) => \`\${key}:\${value[key]};\`)
			.join('');
	}
	return '' + (value || '');
}`;
// What Pug writes in a `data-*` attribute for a value that may be an object: its JSON, an empty
// attribute for `true`, and no attribute for `false`.
const JSON_OF = `function _json(value: any): any {
	const plain = typeof value?.toJSON === 'function' ? value.toJSON() : value;
	if (typeof plain === 'boolean') return plain ? '' : undefined;
	return plain && typeof plain === 'object' ? JSON.stringify(plain) : plain;
}`;
/**
 * What a browser reads for the text of an attribute that Pug does not escape (`href!=`), for the
 * runtime to escape again. An `&` before a name and `=` (`?a=1&b=2`) is no entity. What this
 * cannot tell fails: a quote, which ends the attribute, an entity that is not in the list, and
 * one without its `;`, which a browser reads by the name that it has.
 *
 * The converter runs it on a text, and writes it in each file that has such a value (`RAW`): it
 * reads nothing of this module.
 * @param value
 */
function _raw(value) {
	if (typeof value !== 'string') return value;
	const entities = new Map([
		['amp', '&'],
		['lt', '<'],
		['gt', '>'],
		['quot', '"'],
		['apos', "'"],
		['nbsp', '\u00A0'],
		['copy', '\u00A9'],
	]);
	return value.replaceAll(/"|&(?:#\w*|[a-z][a-z\d]*)[;=]?/gi, (found) => {
		if (/^&[^#].*=$/.test(found)) return found;
		const [, dec, hex, name = ''] =
			/^&(?:#(\d+)|#x([\da-f]+)|(\w+));$/i.exec(found) ?? [];
		const code = Number.parseInt(dec ?? hex ?? '', dec ? 10 : 16);
		// Others are control characters, half of a pair, or read as another character.
		if ((code > 31 && code < 127) || (code > 159 && code < 0xd8_00)) {
			return String.fromCodePoint(code);
		}
		const character = entities.get(name);
		if (character === undefined) {
			throw new Error(`${found} in an attribute that is not escaped (!=): ${value}`);
		}
		return character;
	});
}
const RAW = _raw.toString().replace('(value)', '(value: any): any');
// What the converter leaves to the reader, printed after the count of files.
const warnings = new Set();
// The warnings of the copies, which only a run that writes its output has made.
const copyWarnings = new Set();
// Includes of files that are not Pug which would be stale or lost in the output: any of
// them fails the run, and nothing is written.
const refused = new Set();
// The elements whose content the parser of the build reads as text: a comment in one is
// not a comment, so an @include there is not expanded.
const TEXT_ELEMENTS = new Set('script style title textarea xmp'.split(' '));
const PRE = new Set(['pre']);
// What is rendered where, to find an @include that reaches a text element through another
// component. A unit is what a Pug file writes besides its mixins, one mixin of it, or the
// content it gives to a `block` (of a layout, or of a mixin it calls). Which element that
// content is in is known only when every file is converted (`reachedByText`).
const mixinUnit = (file, name) => `${path.resolve(file)}\0${name}`;
// unit -> the units it renders
const renders = new Map();
// The units rendered in a text element.
const inText = new Set();
// unit -> the files it writes an @include of
const atIncludes = new Map();
// The files that are copied in; a comment with the index of one marks its text in the code
const copies = [];
const addTo = (map, key, value) => map.set(key, (map.get(key) ?? new Set()).add(value));
/**
 * Follows the lines of HTML that a template writes as text (`| <script>`, a conditional
 * comment): what comes between the one that opens an element read as text, or a comment,
 * and the one that closes it is in it, as in a tag.
 * @param text
 * @param ctx
 */
function trackRawText(text, ctx) {
	for (const [token, slash, name] of text.matchAll(/<!--|-->|<(\/?)([a-z]+)\b/gi)) {
		if (ctx.raw === undefined) {
			const opened = token === '<!--' ? '-->' : name?.toLowerCase();
			if (opened === '-->' || (!slash && TEXT_ELEMENTS.has(opened))) {
				ctx.raw = opened;
				ctx.text++;
			}
		} else if (
			ctx.raw === '-->' ? token === '-->' : slash && name?.toLowerCase() === ctx.raw
		) {
			ctx.raw = undefined;
			ctx.text--;
		}
	}
}
/**
 * Records that the component being written renders another unit.
 * @param ctx the context of the component
 * @param unit
 */
function renderUnit(ctx, unit) {
	addTo(renders, ctx.unit, unit);
	if (ctx.text > 0) inText.add(unit);
}
/**
 * The reason line of an include that fails the run.
 * @param unit the unit that includes the file
 * @param abs the file
 * @param why what follows the name of the file
 * @returns the line
 */
function refuse(unit, abs, why) {
	const from = path.relative(srcRoot, unit.split('\0')[0]);
	const name = path.relative(srcRoot, abs);
	const line = `${from}: ${name} ${why(name)}`;
	refused.add(line);
	return line;
}
const readAsText = (name) =>
	`is included in an element whose content is read as text (${[...TEXT_ELEMENTS].join(', ')}, or a tag whose name the build decides), where an @include is not expanded: copy it in with --copy=${name}`;
// Where a `block` is written: `{ unit, name, text, asText }`, `name` empty for that of a mixin
const blockSites = [];
const blockSite = (ctx, name) => ({
	unit: ctx.unit,
	name,
	pre: ctx.pre > 0,
	text: ctx.text > 0,
	asText: variantAt(ctx) === 'InText',
});
// The content given to a block: `{ unit, name, of }`, `of` being the layout or the mixin
const blockContents = [];
// unit -> the contents written in it for the mixins it calls
const callContents = new Map();
/**
 * The units a unit leads to.
 * @param unit
 * @param edges unit -> units
 */
function closureOf(unit, edges) {
	const found = new Set([unit]);
	for (const u of found) for (const next of edges.get(u) ?? []) found.add(next);
	return found;
}
/**
 * The units whose output ends up in a text element: those rendered in one, those a unit
 * among them renders, and the content of a block that is written in one.
 */
function reachedByText() {
	const reached = new Set(inText);
	for (let size = -1; size !== reached.size;) {
		size = reached.size;
		for (const unit of reached) {
			for (const next of renders.get(unit) ?? []) reached.add(next);
		}
		for (const { unit, name, of } of blockContents) {
			// A block of a mixin is in its own body; a named one in anything the layout renders.
			const scope = closureOf(of, name === '' ? callContents : renders);
			const written = blockSites.some(
				(site) =>
					site.name === name &&
					scope.has(site.unit) &&
					(site.text || reached.has(site.unit)),
			);
			if (written) reached.add(unit);
		}
	}
	return reached;
}
// The TSX of each file, written when no include is refused.
const outputs = new Map();
// Props React spells in camel case that its own table does not list.
const propOf = new Map([
	['charset', 'charSet'],
	['itemprop', 'itemProp'],
	['itemtype', 'itemType'],
	['itemid', 'itemID'],
	['itemref', 'itemRef'],
]);
const kindOf = new Map();
for (const [prop, attr, kind] of PROPS) {
	propOf.set(attr.toLowerCase(), prop);
	propOf.set(prop.toLowerCase(), prop);
	kindOf.set(prop, kind);
}
// `tag:prop` of the boolean props that only one element writes (`option:selected`).
const elementBooleans = new Set(
	ELEMENT_BOOLEAN_PROPS.map(([tag, prop]) => `${tag}:${prop}`),
);
// The types of `@types/react` know only the React spelling (`dateTime`, `srcSet`), which
// the table of the runtime has no entry for (React writes them as they are). Names of
// React 19 that `possibleStandardNames` lacks are added by hand after them.
for (const [attr, prop] of [
	...REACT_PROP_NAMES,
	['popovertarget', 'popoverTarget'],
	['popovertargetaction', 'popoverTargetAction'],
]) {
	if (!propOf.has(attr)) propOf.set(attr, prop);
}
// The props that @types/react types as `number` and nothing else (a string is an error).
const NUMBER_PROPS = new Set(
	'tabIndex cols colSpan high low optimum maxLength minLength rows rowSpan size span start border marginHeight marginWidth'.split(
		' ',
	),
);
// The HTML props that React writes as the words "true" and "false" (the table calls them
// booleanish strings): Pug writes a true as an empty attribute and leaves a false out.
// `value` and the SVG props of that kind take other values as well, so they are not here.
const ENUMERATED_BOOLEAN_PROPS = new Set(['contentEditable', 'draggable', 'spellCheck']);
const GLOBALS = new Set([
	'props',
	'undefined',
	'null',
	'true',
	'false',
	'Math',
	'JSON',
	'Object',
	'Array',
	'String',
	'Number',
	'Date',
	'console',
	'NaN',
	'Infinity',
	'Boolean',
	'Symbol',
	'BigInt',
	'RegExp',
	'Error',
	'Map',
	'Set',
	'Intl',
	'parseInt',
	'parseFloat',
	'isNaN',
	'isFinite',
	'encodeURIComponent',
	'decodeURIComponent',
	'encodeURI',
	'decodeURI',
]);
// names every component gets from props
const PROP_NAMES = new Set([
	'page',
	'site',
	'breadcrumbs',
	'titleList',
	'formatDate',
	'content',
	'pages',
	'nav',
	'meta',
]);
// The keys of `PageProps`. The code of any component may read them (`meta` for the other
// names of a page, `data` for a file that is not Pug, `site` for `pkg.production`), and the
// types refuse another value under them.
const PAGE_PROPS = new Set([
	'page',
	'meta',
	'site',
	'data',
	'pages',
	'nav',
	'breadcrumbs',
	'titleList',
	'formatDate',
]);
// Names of a parameter that a prop cannot have: the keys of `PageProps`, and what JSX takes
// for itself.
const RESERVED_PROPS = new Set([...PAGE_PROPS, 'children', 'key', 'ref']);
// The names that the code of a component uses itself, besides `html`, which only some import: a
// parameter that has one is renamed, and a variable that has one would hide it.
const OWN_NAMES =
	/^(?:props|_eachOf|_escape|_classes|_style|_raw|_json|_data|_vars|_entries|_arg\d+)$/;
// The names of the data files (without the extension) are variables in Pug and keys of `data`.
const DATA_VARS = new Set(['data', 'blocks']);
try {
	for (const f of readdirSync(path.join(libs, 'data'))) {
		const key = f.replace(/\.[^.]+$/, '');
		if (/^[A-Z_$][\w$]*$/i.test(key) && !f.startsWith('.')) DATA_VARS.add(key);
	}
} catch {
	// a project without a data directory
}

/**
 *
 * @param expr
 * @param declared
 */
function free(expr, declared) {
	let ast;
	try {
		ast = acorn.parseExpressionAt(`(${expr})`, 0, { ecmaVersion: 'latest' });
	} catch (error) {
		throw new Error(`cannot parse expression: ${expr}: ${error.message}`);
	}
	const names = new Set();
	walkFree(ast, new Set(declared), names);
	return names;
}

/**
 * The free variables of a statement (an `if`, a loop, a block): what it reads
 * and does not declare itself.
 * @param node A statement of an acorn program
 * @param declared Names that are known
 */
function freeStatement(node, declared) {
	const names = new Set();
	walkFree(node, new Set(declared), names);
	return names;
}

/**
 * The names a node assigns to (`x = 1`, `x += 1`, `x++`).
 * @param node
 * @param out
 */
function assignedNames(node, out = new Set()) {
	if (!node || typeof node.type !== 'string') return out;
	if (node.type === 'AssignmentExpression') {
		// `x = 1`, and `[a, b] = [b, a]` / `({ a } = o)`: the names of the target.
		for (const n of bindingNames(node.left)) out.add(n);
	}
	if ((node.type === 'ForInStatement' || node.type === 'ForOfStatement') && node.left) {
		// `for (x of list)`: a declaration (`for (const x ...)`) has none to give.
		for (const n of bindingNames(node.left)) out.add(n);
	}
	if (node.type === 'UpdateExpression' && node.argument.type === 'Identifier') {
		out.add(node.argument.name);
	}
	for (const key of Object.keys(node)) {
		const v = node[key];
		if (Array.isArray(v)) for (const c of v) assignedNames(c, out);
		else if (v && typeof v.type === 'string') assignedNames(v, out);
	}
	return out;
}

/**
 * Collects into `names` the identifiers below `node` that `scope` does not hold.
 * @param node
 * @param scope A set of names, which declarations in the node add to
 * @param names
 */
function walkFree(node, scope, names) {
	if (!node || typeof node.type !== 'string') return;
	switch (node.type) {
		case 'Identifier': {
			if (!scope.has(node.name)) names.add(node.name);
			return;
		}
		case 'MemberExpression': {
			walkFree(node.object, scope, names);
			if (node.computed) walkFree(node.property, scope, names);
			return;
		}
		case 'Property': {
			if (node.computed) walkFree(node.key, scope, names);
			walkFree(node.value, scope, names);
			return;
		}
		case 'VariableDeclaration': {
			for (const d of node.declarations) for (const n of bindingNames(d.id)) scope.add(n);
			for (const d of node.declarations) {
				walkFree(d.id, scope, names);
				walkFree(d.init, scope, names);
			}
			return;
		}
		case 'FunctionDeclaration':
		case 'ArrowFunctionExpression':
		case 'FunctionExpression': {
			if (node.type === 'FunctionDeclaration' && node.id) scope.add(node.id.name);
			const inner = new Set(scope);
			for (const p of node.params) for (const n of bindingNames(p)) inner.add(n);
			// The defaults of the parameters read names too.
			for (const p of node.params) walkFree(p, inner, names);
			walkFree(node.body, inner, names);
			return;
		}
		case 'BlockStatement':
		case 'ForStatement':
		case 'ForOfStatement':
		case 'ForInStatement': {
			// A declaration inside belongs to the block.
			const inner = new Set(scope);
			for (const key of Object.keys(node)) {
				const v = node[key];
				if (Array.isArray(v)) for (const c of v) walkFree(c, inner, names);
				else if (v && typeof v.type === 'string') walkFree(v, inner, names);
			}
			return;
		}
		default: {
			for (const key of Object.keys(node)) {
				const v = node[key];
				if (Array.isArray(v)) for (const c of v) walkFree(c, scope, names);
				else if (v && typeof v.type === 'string') walkFree(v, scope, names);
			}
		}
	}
}

/**
 *
 * @param expr
 */
function mapExpr(expr) {
	return mapData(expr.replaceAll(/(?<![.\w$])block(?![\w$])/g, 'props.children'));
}

/**
 * The part of `mapExpr` that the parameters of a mixin take too, one of which may be named
 * `block`.
 * @param expr
 */
function mapData(expr) {
	return (
		expr
			// `locals[...]` reads a data file by a name that is not an identifier.
			.replaceAll(/(?<![.\w$])locals(?=\[)/g, 'props.data')
			.replaceAll(/\bpkg\.production\./g, 'site.')
			.replaceAll(/\bfilters\.date\(/g, 'formatDate(')
	);
}

const converted = new Map();
// What the module of a file declares, and the names its imports were given (`localName`).
const moduleNames = new Map();
// Why a file could not be converted: what refers to it fails for the same reason, so that
// no module is written that imports one that is not.
const failed = new Map();
// file -> the names of its mixins that another module calls and it exports only then (one
// defined below the top, one at the top of a file that extends a layout). Like `preNeeds`,
// only the calls tell, so the file is converted again.
const exportNeeds = new Map();
// unit of a mixin or of the body of a file -> what its component reads of the scope around
// it, and its text: a page that calls a mixin of its layout cannot pass what the layout declares.
const unitReads = new Map();
// file -> the constants at the top of its module, and the code of them
const fileConstants = new Map();
const fileConstantCode = new Map();
// What a mixin or a file writes depends on the element that it is called in, so each is up to
// three components, the plain one and those named with one of these at the end:
// - `Pre`, for a call in a `pre`: JSX drops the line breaks and the indentation of a text,
//   which are written as strings there.
// - `InText`, for a call in an element whose content is text (`TEXT_ELEMENTS`): what Pug
//   writes in it is one string, escaped as Pug does and not as the runtime does (`textParts`).
// Only the calls tell which are needed, so the file of each is converted once more when the
// calls are all seen.
// variant -> file -> the names of its mixins, and `BODY` for what the file writes besides them
const variantNeeds = { Pre: new Map(), InText: new Map() };
const BODY = '*';
/**
 * The variant that a call or an include asks for where it is written.
 * @param ctx
 * @returns the end of the name of the component, empty for the plain one
 */
function variantAt(ctx) {
	if (ctx.asText > 0 || inRawText(ctx)) return 'InText';
	return ctx.pre > 0 ? 'Pre' : '';
}
/**
 * Records that a variant of something of a file is called.
 * @param variant
 * @param file the Pug file that defines the mixin or is included
 * @param key the name of the mixin, or `BODY` for the markup the file writes itself
 */
function requestVariant(variant, file, key) {
	if (variant !== '') addTo(variantNeeds[variant], file, key);
}
/**
 * What the calls seen so far ask of a file. A call met while the file is converted asks
 * again, and the file is converted once more.
 * @param file
 * @returns name of a mixin, or `BODY` -> the variants to write, the plain one first
 */
function variantsAsked(file) {
	const variants = Object.keys(variantNeeds);
	const asked = variants.map((variant) => new Set(variantNeeds[variant].get(file)));
	return (key) => ['', ...variants.filter((_, i) => asked[i].has(key))];
}
/**
 * The names that the components of a mixin or of a file may have.
 * @param name that of the plain one
 */
const variantNames = (name) => ['', ...Object.keys(variantNeeds)].map((v) => name + v);
/**
 * Makes a context write a variant.
 * @param ctx
 * @param variant
 */
function enterVariant(ctx, variant) {
	if (variant === 'Pre') ctx.pre = 1;
	if (variant === 'InText') ctx.asText = 1;
}
/**
 * Stops where the component of a variant would take the name of a mixin of the file.
 * @param what what the variant is of
 * @param name that of its plain component
 * @param variants
 * @param isTaken
 */
function assertVariantsFree(what, name, variants, isTaken) {
	for (const variant of variants) {
		if (variant === '' || !isTaken(name + variant)) continue;
		const where = variant === 'Pre' ? 'a pre' : 'an element whose content is text';
		throw new Error(
			`${what} in ${where}, and ${name}${variant} is a mixin of the file already: write it by hand`,
		);
	}
}
// `--pretty`: write out the white space that Pug's `pretty` option puts into pages.
const PRETTY = process.argv.includes('--pretty');
const PUG_INLINE = new Set([
	'a',
	'abbr',
	'acronym',
	'b',
	'br',
	'code',
	'em',
	'font',
	'i',
	'img',
	'ins',
	'kbd',
	'map',
	'samp',
	'small',
	'span',
	'strong',
	'sub',
	'sup',
]);

/**
 * Whether the expression is one string literal (and not `"a" + b`).
 * @param source
 */
function isStringLiteral(source) {
	try {
		const node = acorn.parseExpressionAt(source, 0, { ecmaVersion: 'latest' });
		return (
			node.type === 'Literal' &&
			typeof node.value === 'string' &&
			node.end === source.length
		);
	} catch {
		return false;
	}
}

/**
 * Whether the code only declares (`const`, `let`, `var`, `function`).
 * @param code
 */
function declaresOnly(code) {
	try {
		const program = acorn.parse(mapExpr(code), { ecmaVersion: 'latest' });
		return program.body.every(
			(n) => n.type === 'VariableDeclaration' || n.type === 'FunctionDeclaration',
		);
	} catch {
		return false;
	}
}

/**
 * pug-code-gen's `tagCanInline`: only text without a line break and inline tags inside.
 * @param nodes
 */
function canInline(nodes) {
	return nodes.every(
		(k) =>
			(k.type === 'Text' && !/\n/.test(k.val)) ||
			// `time= x` on one line is inline; `= x` on a line of its own is not.
			(k.type === 'Code' && k.isInline === true) ||
			(k.type === 'Tag' && PUG_INLINE.has(k.name)),
	);
}
const queue = [];

/**
 *
 * @param file
 */
function pascal(file) {
	return (
		path
			.basename(file, '.pug')
			// What a name of JavaScript cannot have (`it's.pug`) separates words too.
			.split(/(?:[^\p{ID_Continue}$]|_)+/u)
			.filter(Boolean)
			.map((s) => s[0].toUpperCase() + s.slice(1))
			.join('')
			.replace(/^(\d)/, 'Page$1')
	);
}

/**
 *
 * @param text
 */
function jsxText(text) {
	if (/</.test(text)) throw new Error(`raw HTML in text is not supported: ${text}`);
	// An entity (`&nbsp;`) is what Pug passed on as it was, and JSX reads it the same way.
	const bare = text.replaceAll(/&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);/g, '');
	if (/[{}]/.test(text) || /&/.test(bare)) return `{${JSON.stringify(text)}}`;
	// A `>` in JSX text is a syntax error of TypeScript: the entity reads as the same text.
	return text.replaceAll('>', '&gt;');
}

/**
 * A text with the white space at its ends that shows. JSX drops it at the ends of a line,
 * while Pug writes it: next to an element or a `#{}` of the same line it separates words. At
 * a line break of the template it shows as the break does, so it can go.
 * @param n the text node, with `afterBreak` and `beforeBreak` for such a break next to it
 */
function spacedText(n) {
	const text = n.val;
	const lead = !n.afterBreak && /^\s/.test(text);
	const trail = !n.beforeBreak && /\s$/.test(text);
	if (!lead && !trail) return jsxText(text);
	// A string shows an entity as it is written: the parts are apart then.
	if (!/&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);/.test(text)) {
		return `{${JSON.stringify(text)}}`;
	}
	const [, head, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
	const space = (part, shows) => (shows ? `{${JSON.stringify(part)}}` : '');
	return `${space(head, lead)}${jsxText(core)}${space(tail, trail)}`;
}

/**
 * A mixin's name as a component's: JSX takes a lower case name for an element.
 * @param name
 */
function component(name) {
	// `c-header` is `CHeader`.
	return name
		.split(/[-_]/)
		.map((s) => (s ? s[0].toUpperCase() + s.slice(1) : s))
		.join('');
}

/**
 *
 * @param file
 */
function newContext(file) {
	return {
		file,
		unit: path.resolve(file),
		// How many elements read as text the walk is in. One whose name the build decides counts
		// as one, which `asText` does not: what is in it is written as in any element.
		text: 0,
		asText: 0,
		pre: 0,
		declared: new Set(),
		used: new Set(),
		imports: new Map(),
		rt: new Set(),
		assigned: new Set(),
		usesEach: false,
		usesEscape: false,
		usesClasses: false,
		usesStyle: false,
		shadowed: new Set(),
		named: new Map(),
		// component name -> { name, params, file, def } of each mixin a call may name, with:
		// `inner`, defined below the top of its file; `unexported`, at the top of a file that
		// extends a layout; `lazy`, imported when a call asks for it; `outer`, one of those two
		// that an included file gave; `chain`, what the layout that gave it declares;
		// `ofLayout`, whether the `block vars` of the page reach it.
		mixins: new Map(),
		scope: [],
		nesting: 0,
		// The declarations at the top of the component: a string is always written (the
		// `let` of a name the code assigns, a default of the vars of a layout), and a
		// `declarationEntry` is left out when nothing reads it (`keptHoisted`).
		hoisted: [],
		// The names the code assigns without declaring them.
		undeclared: new Set(),
		// The names of the `each` loops the code has (a write to one stays in the loop).
		loopVars: new Set(),
		// The declarations inside the functions that the code being written is in, and the
		// names that went out of reach with such a function (`closeScope`).
		scopeDecls: [],
		lost: new Set(),
		// The names that the files it includes declare.
		includedDecls: new Set(),
		// The calls of the mixins that come from a layout, or that an included file does not
		// export by itself (`assertPassable`).
		chainCalls: [],
		// Those of every mixin of another module (`assertSettled`).
		importedCalls: [],
		// The lines of `refused` that a mixin which nothing calls takes back (`calledParts`).
		refusals: [],
		// The names that the code written so far has given a value, or may have, and what its
		// functions write: a declaration that reads one stays where it is (`staysInPlace`).
		touched: new Set(),
		writtenByCalls: new Set(),
		// Whether something was written before.
		started: false,
		// Whether a declaration that is not at the head was left out (`readStatements`).
		leftOut: false,
		// The names of the `each` loops that hide a variable of the same name.
		overLoop: new Set(),
		// The mixins of other modules that the calls need exported (`exportNeeds`).
		needs: [],
		// For the code of a mixin: the names declared here that are of the template, and the
		// mixins of the files that the mixin includes (`passesName`).
		within: undefined,
	};
}

/**
 * The name under which a module imports something: the name it is exported with, with a
 * number when the module declares a component of that name (`index.pug` that extends
 * `layouts/index.pug`, a mixin of its own) or imports something else under it.
 * @param ctx
 * @param spec the module
 * @param name the exported name; for the default export, the name it would be given
 * @param isDefault
 */
function localName(ctx, spec, name, isDefault = false) {
	const { components, mixins, imports } = moduleNames.get(ctx.file);
	const key = isDefault ? spec : `${spec}\0${name}`;
	let local = imports.get(key);
	if (local === undefined) {
		const taken = new Set([...components, ...mixins, 'PageProps', ...imports.values()]);
		local = name;
		for (let i = 2; taken.has(local); i++) local = `${name}${i}`;
		imports.set(key, local);
	}
	return local;
}

/**
 * The names of the components that the module of a file may declare.
 * @param file
 */
function componentNames(file) {
	return new Set([pascal(file), `${pascal(file)}Body`].flatMap(variantNames));
}

/**
 * The path of the module that a file is converted to.
 * @param file
 */
function outFileOf(file) {
	const rel = path.relative(path.join(srcRoot, '__assets'), file);
	return path.join(outRoot, '__assets', rel.replace(/\.pug$/, '.tsx'));
}

/**
 * The module of a converted file, as an import of another one names it.
 * @param from the Pug file that imports
 * @param to the Pug file that is imported
 */
function specOf(from, to) {
	const spec = path.relative(path.dirname(outFileOf(from)), outFileOf(to));
	return spec.startsWith('.') ? spec : `./${spec}`;
}

/**
 * The files that the imports of a module name.
 * @param outFile the module
 * @param [text] its text
 */
function importsOf(outFile, text = '') {
	return [...text.matchAll(/^import .*'(\.(?:[^'\\]|\\.)*)';$/gm)].map(([, spec]) =>
		path.resolve(path.dirname(outFile), spec.replaceAll(/\\(.)/g, '$1')),
	);
}

/**
 * A module specifier as a string of the output.
 * @param spec
 */
function quoted(spec) {
	const escaped = spec
		.replaceAll('\\', '\\\\')
		.replaceAll("'", "\\'")
		.replaceAll('\n', '\\n')
		.replaceAll('\r', '\\r');
	return `'${escaped}'`;
}

/**
 * Imports a component of another module by its exported name.
 * @param ctx
 * @param spec
 * @param name
 */
function importNamed(ctx, spec, name) {
	const names = ctx.named.get(spec) ?? [];
	if (!names.includes(name)) ctx.named.set(spec, [...names, name]);
}

/**
 * The parameters of a mixin: `a, b = "x"` -> [{ name, init }].
 * @param args
 * @param separate the positions of the parameters that the call passes under `_arg<n>`
 * (`separatedParams`)
 */
function mixinParams(args, separate = new Set()) {
	if (!args || !args.trim()) return [];
	const source = `(${mapData(args)}) => 0`;
	const ast = acorn.parseExpressionAt(source, 0, { ecmaVersion: 'latest' });
	if (ast.params.some((p) => bindingNames(p).includes('attributes'))) {
		throw new Error(
			'a mixin has a parameter named attributes, which Pug gives the attributes of the call: rename it',
		);
	}
	return ast.params.map((p, i) => {
		if (p.type === 'RestElement') {
			if (p.argument.type !== 'Identifier') {
				throw new Error(
					`the mixin parameter ${source.slice(p.start, p.end)} takes apart the rest of the arguments: write it by hand`,
				);
			}
			const rest = { name: p.argument.name, rest: true };
			return separate.has(i) ? { ...rest, prop: `_arg${i}` } : rest;
		}
		const target = p.type === 'AssignmentPattern' ? p.left : p;
		if (
			target.type === 'ArrayPattern' ||
			(target.type === 'ObjectPattern' && (separate.has(i) || !canSpread(p, target)))
		) {
			// `[a, b]`, or a pattern whose keys cannot be props: the call passes the value as one
			// prop, which the component takes apart.
			const wrapped = `({ _arg${i}: ${source.slice(p.start, p.end)} }) => 0`;
			const [object] = acorn.parseExpressionAt(wrapped, 0, {
				ecmaVersion: 'latest',
			}).params;
			return {
				name: `_arg${i}`,
				array: true,
				pattern: wrapped.slice(object.start, object.end),
				names: patternNames(target),
				units: patternUnits(object, wrapped),
			};
		}
		if (target.type === 'ObjectPattern') {
			// `{ lang = "ja" } = {}`: the call passes an object whose keys are props.
			return {
				name: undefined,
				pattern: source.slice(target.start, target.end),
				keys: target.properties
					.filter((q) => q.type === 'Property')
					.map((q) => (q.key.type === 'Identifier' ? q.key.name : String(q.key.value))),
				names: patternNames(target),
				units: patternUnits(target, source),
			};
		}
		const param =
			p.type === 'AssignmentPattern'
				? { name: p.left.name, init: source.slice(p.right.start, p.right.end) }
				: { name: p.name };
		return separate.has(i) ? { ...param, prop: `_arg${i}` } : param;
	});
}

/**
 * Whether the keys of an object pattern can be props of their own. A whole default, a rest
 * that is all of the pattern (it would take every prop) and a key that is computed need the
 * object as one value.
 * @param param
 * @param pattern the object pattern of the parameter
 */
function canSpread(param, pattern) {
	const { right } = param;
	const emptyDefault =
		right === undefined ||
		(right.type === 'ObjectExpression' && right.properties.length === 0);
	return (
		emptyDefault &&
		!(pattern.properties.length === 1 && pattern.properties[0].type === 'RestElement') &&
		pattern.properties.every((q) => !q.computed || q.key.type === 'Literal')
	);
}

/**
 * The names an object pattern declares.
 * @param pattern
 */
function patternNames(pattern) {
	return bindingNames(pattern);
}

/**
 * The keyword of a declaration: `let` if the body assigns to any of the names.
 * @param isLet
 * @param names
 */
function declKind(isLet, names) {
	return names.some((n) => isLet(n)) ? 'let' : 'const';
}

const keepText = (text) => text;

/**
 * The pieces of an object pattern that can be declared apart: `{ a = 1, b: { c, d } }` is
 * `a = 1`, `b: { c }` and `b: { d }`, so that the body's assignment to one name does not
 * make `let` of the others (`prefer-const` refuses them, and `--fix` cannot split them).
 * What cannot be cut (a level with a rest, which takes what the other properties leave; a
 * computed key, which would run again for each piece; an array pattern; a pattern with a
 * default) stays one piece, see {@link patternUnit}.
 * @param pattern
 * @param source - The code that the nodes' positions are from.
 * @param wrap - Puts the text of a piece into the patterns around it.
 * @returns The pieces in the order of the pattern: `build(isLet, taken)` gives the keyword,
 * the code, and the declarations that follow it.
 */
function patternUnits(pattern, source, wrap = keepText) {
	const rest = pattern.properties.find((p) => p.type === 'RestElement');
	if (rest) {
		const first = pattern.properties[0];
		return [patternUnit(source, first.start, rest.end, wrap, (walk) => walk(pattern))];
	}
	return pattern.properties.flatMap((p) => {
		if (
			p.value.type === 'ObjectPattern' &&
			!p.computed &&
			p.value.properties.length > 0
		) {
			const key = source.slice(p.start, p.value.start);
			return patternUnits(p.value, source, (text) => wrap(`${key}{ ${text} }`));
		}
		return [patternUnit(source, p.start, p.end, wrap, (walk) => walk(p))];
	});
}

/**
 * A pattern without what binds only names that are not read: the types refuse those. An
 * element of an array leaves a hole. An object with a rest that is read is kept whole (the
 * types allow the names beside a rest, and the rest would take what was left out).
 * @param node
 * @param reads
 * @param source - The code that the nodes' positions are from.
 * @returns The text, or `undefined` when nothing of it is read.
 */
function readPart(node, reads, source) {
	const text = () => source.slice(node.start, node.end);
	switch (node.type) {
		case 'Identifier': {
			return reads.has(node.name) ? node.name : undefined;
		}
		case 'AssignmentPattern': {
			const left = readPart(node.left, reads, source);
			return left === undefined
				? undefined
				: `${left} = ${source.slice(node.right.start, node.right.end)}`;
		}
		case 'ObjectPattern': {
			const rest = node.properties.find((p) => p.type === 'RestElement');
			// The names beside a rest that is read keep it from taking them.
			if (rest && reads.has(rest.argument.name)) return text();
			const parts = node.properties.flatMap((p) => {
				if (p === rest) return [];
				const value = readPart(p.value, reads, source);
				if (value === undefined) return [];
				return [p.shorthand ? value : `${source.slice(p.start, p.value.start)}${value}`];
			});
			return parts.length > 0 ? `{ ${parts.join(', ')} }` : undefined;
		}
		case 'ArrayPattern': {
			const parts = node.elements.map((e) =>
				e ? (readPart(e, reads, source) ?? '') : '',
			);
			while (parts.length > 0 && parts.at(-1) === '') parts.pop();
			return parts.length > 0 ? `[${parts.join(', ')}]` : undefined;
		}
		default: {
			return bindingNames(node).some((n) => reads.has(n)) ? text() : undefined;
		}
	}
}

/**
 * One piece of a pattern, and how to declare it. When the body assigns to some of its names but
 * not to all, it is declared with `const` and those names are renamed in it (`id: _id`) and
 * declared after it (`let id = _id;`). A default that reads a renamed name reads the new
 * name, which is the value that the original read too: the body has not run yet.
 * @param source
 * @param start - Where the text of the piece starts in the source.
 * @param end
 * @param wrap
 * @param visit - Calls `walk` with the node that holds the bindings.
 */
function patternUnit(source, start, end, wrap, visit) {
	const bindings = [];
	const expressions = [];
	const walk = (node, shorthand = false) => {
		switch (node.type) {
			case 'Identifier': {
				bindings.push({ name: node.name, start: node.start, end: node.end, shorthand });
				break;
			}
			case 'Property': {
				if (node.computed) expressions.push(node.key);
				walk(node.value, node.shorthand);
				break;
			}
			case 'ObjectPattern': {
				for (const p of node.properties) walk(p);
				break;
			}
			case 'ArrayPattern': {
				for (const element of node.elements) if (element) walk(element);
				break;
			}
			case 'AssignmentPattern': {
				walk(node.left, shorthand);
				expressions.push(node.right);
				break;
			}
			case 'RestElement': {
				walk(node.argument);
				break;
			}
		}
	};
	visit(walk);
	const names = bindings.map((b) => b.name);
	let part;
	visit((node) => {
		part = node;
	});
	return {
		names,
		code: wrap(source.slice(start, end)),
		sideEffects: expressions.some((e) => mayDoSomething(e)),
		// The piece without what binds only names that are not in `reads`.
		only: (reads) => {
			// The pattern with a rest takes what the other properties leave.
			if (part.type !== 'Property') return;
			const value = readPart(part.value, reads, source);
			const key = source.slice(part.start, part.value.start);
			const whole = `({ ${part.shorthand ? value : `${key}${value}`} }) => 0`;
			const [object] = acorn.parseExpressionAt(whole, 0, {
				ecmaVersion: 'latest',
			}).params;
			return patternUnits(object, whole, wrap);
		},
		build: (isLet, taken) => {
			const letNames = names.filter((n) => isLet(n));
			const code = source.slice(start, end);
			if (letNames.length === 0 || letNames.length === names.length) {
				return { kind: declKind(isLet, names), text: wrap(code), after: [] };
			}
			const alias = new Map();
			for (const name of new Set(letNames)) {
				let to = `_${name}`;
				while (taken.has(to)) to += '_';
				taken.add(to);
				alias.set(name, to);
			}
			const edits = [];
			for (const b of bindings) {
				const to = alias.get(b.name);
				if (to)
					edits.push({
						start: b.start,
						end: b.end,
						text: b.shorthand ? `${b.name}: ${to}` : to,
					});
			}
			let readsInFunction = false;
			for (const expression of expressions) {
				readsInFunction ||= renameReads(expression, alias, edits);
			}
			// A function in a default may declare the name again: leave it as it is then.
			if (readsInFunction) return { kind: 'let', text: wrap(code), after: [] };
			let text = code;
			for (const e of edits.toSorted((a, b) => b.start - a.start)) {
				text = text.slice(0, e.start - start) + e.text + text.slice(e.end - start);
			}
			return {
				kind: 'const',
				text: wrap(text),
				after: [...alias].map(([name, to]) => `let ${name} = ${to};`),
			};
		},
	};
}

/**
 * Adds an edit for each read of a name that is renamed, in an expression.
 * @param expression
 * @param alias - The new name for each name.
 * @param edits - Where the edits go.
 * @returns Whether a function that may declare a name again was met (a block body, or a
 * parameter of that name): this does not follow the scopes, so the caller leaves the names.
 */
function renameReads(expression, alias, edits) {
	let inFunction = false;
	const declares = (param) => bindingNames(param).some((n) => alias.has(n));
	const visit = (node, parent, key) => {
		if (!node || typeof node.type !== 'string') return;
		if (/Function/.test(node.type)) {
			// A block may declare the name again, and so may a parameter.
			if (node.body.type === 'BlockStatement' || node.params.some((p) => declares(p))) {
				inFunction = true;
			}
		}
		if (node.type === 'Identifier') {
			const to = alias.get(node.name);
			const isName =
				(parent?.type === 'Property' && key === 'key' && !parent.computed) ||
				(parent?.type === 'MemberExpression' && key === 'property' && !parent.computed);
			if (to && !isName) {
				const shorthand = parent?.type === 'Property' && parent.shorthand;
				edits.push({
					start: node.start,
					end: node.end,
					text: shorthand ? `${node.name}: ${to}` : to,
				});
			}
			return;
		}
		// `{ a = 1 }`: the name is that of the key too, and the default is read apart.
		if (
			node.type === 'Property' &&
			node.shorthand &&
			node.value.type === 'AssignmentPattern'
		) {
			visit(node.value.left, node, 'value');
			visit(node.value.right, node.value, 'right');
			return;
		}
		for (const [k, value] of Object.entries(node)) {
			// A shorthand property is one name that the key and the value both point to.
			if (node.type === 'Property' && node.shorthand && k === 'key') continue;
			if (Array.isArray(value)) for (const v of value) visit(v, node, k);
			else if (value && typeof value === 'object') visit(value, node, k);
		}
	};
	visit(expression, undefined, '');
	return inFunction;
}

// What running an expression may do besides giving its value. A function written in it
// is not run where it is written.
const EFFECTS = new Set([
	'CallExpression',
	'NewExpression',
	'AssignmentExpression',
	'UpdateExpression',
	'TaggedTemplateExpression',
	'AwaitExpression',
	'YieldExpression',
	'ImportExpression',
]);

/**
 * Whether evaluating the node can do something besides giving a value.
 * @param node
 */
function mayDoSomething(node) {
	if (!node || typeof node.type !== 'string') return false;
	// `list.join('')`, `list.map((x) => x.name)`: the functions given to it run.
	const { callee } = node;
	if (
		node.type === 'CallExpression' &&
		callee.type === 'MemberExpression' &&
		!callee.computed &&
		PURE_METHODS.has(callee.property.name)
	) {
		const runs = (a) =>
			isLiteral(a) ? false : !/Function/.test(a.type) || mayDoSomething(a.body);
		return mayDoSomething(callee.object) || node.arguments.some(runs);
	}
	if (EFFECTS.has(node.type)) return true;
	if (node.type === 'UnaryExpression' && node.operator === 'delete') return true;
	if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
		return false;
	}
	for (const [key, value] of Object.entries(node)) {
		if (key === 'type' || key === 'start' || key === 'end') continue;
		const children = Array.isArray(value) ? value : [value];
		if (children.some((c) => c && typeof c === 'object' && mayDoSomething(c)))
			return true;
	}
	return false;
}

/**
 * A declaration that goes to the top of a component, with the names it declares and
 * whether it can be left out when nothing reads them.
 * @param source - The Pug code
 * @param code - The code written for it
 */
function declarationEntry(source, code) {
	const program = acorn.parse(mapExpr(source), { ecmaVersion: 'latest' });
	const names = [];
	let sideEffects = false;
	for (const st of program.body) {
		if (st.type === 'FunctionDeclaration') {
			names.push(st.id.name);
			continue;
		}
		for (const d of st.declarations) {
			names.push(...bindingNames(d.id));
			if (mayDoSomething(d.init) || mayDoSomething(d.id)) sideEffects = true;
		}
	}
	return { code, names, sideEffects };
}

/**
 * The declarations at the top of a component that something reads. One that nothing
 * reads is left out (the types refuse an unused local), unless its code may do something:
 * that one is written, with a `warning:`.
 *
 * Why the parser here and not `isIdentifierUsed` (which the mixins and the constants of
 * a module use): leaving out a declaration that is read breaks the component, and a name
 * that only the text of an attribute holds (`property="og:url"`) would keep one that the
 * types refuse. `isIdentifierUsed` errs only on the side of keeping what could go, which
 * is enough to decide whether a component or a constant of the module is written.
 * @param ctx
 * @param rest - The rest of the component, as TSX statements
 */
function keptHoisted(ctx, rest) {
	const entries = ctx.hoisted.map((h) => (typeof h === 'string' ? { code: h } : h));
	// Nothing that could go: the parser is not run.
	if (!ctx.leftOut && !entries.some((e) => e.names))
		return { hoisted: entries.map((e) => e.code), reads: undefined };
	const restReads = readNames(rest);
	// Code the parser cannot read is kept as it is: nothing is left out.
	if (restReads === undefined) {
		return { hoisted: entries.map((e) => e.code), reads: undefined };
	}
	const readsOf = new Map(entries.map((e) => [e, readNames(e.code)]));
	const out = new Set();
	// A declaration the parser cannot read counts as reading every name.
	const reads = (e, n) => {
		const r = readsOf.get(e);
		return r === undefined || r.has(n);
	};
	const readByRest = (entry) =>
		entry.names.some(
			(n) =>
				restReads.has(n) ||
				entries.some((e) => e !== entry && !out.has(e) && reads(e, n)),
		);
	for (let changed = true; changed;) {
		changed = false;
		for (const entry of entries) {
			if (!entry.names || out.has(entry) || entry.sideEffects || readByRest(entry))
				continue;
			out.add(entry);
			changed = true;
		}
	}
	for (const entry of entries) {
		if (entry.names && entry.sideEffects && !readByRest(entry)) {
			warnUnread(entry.names, ctx);
		}
	}
	const kept = entries.filter((e) => !out.has(e));
	if (out.size === 0 && !ctx.leftOut)
		return { hoisted: kept.map((e) => e.code), reads: undefined };
	// What the component still reads, for the names it takes from the props.
	const all = new Set(restReads);
	for (const e of kept) {
		const r = readsOf.get(e);
		if (r === undefined) return { hoisted: kept.map((e) => e.code), reads: undefined };
		for (const n of r) all.add(n);
	}
	return { hoisted: kept.map((e) => e.code), reads: all };
}

/**
 * The declarations of the parameters of a mixin that its component reads: the types refuse
 * a name that is declared and never read. One that the default of another reads stays
 * while that one does. One whose default may do something is not left out, as Pug runs it:
 * the default is written as a statement, at the place of its parameter.
 * @param declarations `{ names, code, sideEffects, run }` for each
 * @param text the rest of the component
 * @returns the declarations to write, and `{ names, statement }` for a default that only runs
 */
function readParams(declarations, text) {
	const reads = readNames(text);
	// Code the parser cannot read is kept as it is: nothing is left out.
	if (reads === undefined) return declarations;
	const all = new Set(reads);
	const isRead = (d) => d.names.some((n) => all.has(n));
	// A default is evaluated when its name is read, or when it may do something.
	const evaluated = new Set();
	for (let changed = true; changed;) {
		changed = false;
		for (const d of declarations) {
			if (evaluated.has(d) || (!d.sideEffects && !isRead(d))) continue;
			evaluated.add(d);
			changed = true;
			const others = readNames(`const { ${d.code} } = 0;`);
			if (others === undefined) return declarations;
			for (const name of others) all.add(name);
		}
	}
	return declarations
		.filter((d) => evaluated.has(d))
		.flatMap((d) => {
			if (isRead(d)) {
				return d.sideEffects || d.names.every((n) => all.has(n))
					? [d]
					: (d.only?.(all) ?? [d]);
			}
			if (!d.run) {
				throw new Error(
					`nothing reads ${d.names.join(', ')}, and the default of the pattern may do something: write it by hand`,
				);
			}
			return [{ names: d.names, statement: d.run }];
		});
}

/**
 * Whether a function in the code has a parameter whose type is not known. That of a default
 * which is a literal (`(a = 0) => a`) is.
 * @param node
 */
function needsTypes(node) {
	if (!node || typeof node !== 'object') return false;
	if (Array.isArray(node)) return node.some((n) => needsTypes(n));
	const isTyped = (p) =>
		p.type === 'AssignmentPattern' &&
		p.right.type === 'Literal' &&
		p.right.value !== null;
	if (/Function/.test(node.type) && node.params.some((p) => !isTyped(p))) return true;
	return Object.values(node).some((value) => needsTypes(value));
}

/**
 * The inside of an object pattern, with types for the functions in its defaults.
 * @param text
 */
function typedPattern(text) {
	const [head, tail] = ['const { ', ' } = 0;'];
	const code = `${head}${text}${tail}`;
	const program = acorn.parse(code, { ecmaVersion: 'latest' });
	if (!needsTypes(program)) return text;
	const typed = typedProgram(code, program);
	return typed.slice(head.length, -tail.length);
}

/**
 * The code of one component: the function (the imports are written by the caller).
 * @param ctx
 * @param name
 * @param body
 * @param exported
 * @param params
 */
function componentText(ctx, name, body, exported, params) {
	// The defaults of the parameters read names too (`{ b = a } = {}`).
	const rest = [
		`(\n${body}\n);`,
		...params.filter((p) => p.init).map((p) => `(${p.init});`),
		...params.filter((p) => p.pattern).map((p) => `const ${p.pattern} = {};`),
	].join('\n');
	const { hoisted, reads: stillRead } = keptHoisted(ctx, rest);
	const parameters = params.flatMap((p) => {
		if (p.pattern) return p.units;
		const binding = p.prop ? `${p.prop}: ${p.name}` : p.name;
		const code = p.init ? `${binding} = ${p.init}` : binding;
		const sideEffects =
			p.init !== undefined &&
			mayDoSomething(acorn.parseExpressionAt(p.init, 0, { ecmaVersion: 'latest' }));
		const build = (isLet) => ({
			kind: declKind(isLet, [p.name]),
			text: code,
			after: [],
		});
		// At the head of a statement, `{` is a block and `function` declares.
		const typed = p.init && typedExpression(p.init, acorn);
		const value = /^(?:\{|(?:async\s+)?function\b|class\b)/.test(p.init)
			? `(${typed})`
			: typed;
		const run = sideEffects
			? `if ((props as any).${p.prop ?? p.name} === undefined) ${value};`
			: undefined;
		return [{ names: [p.name], code, sideEffects, build, run }];
	});
	// A default that writes a variable would write the copy that the component has of it.
	const own = new Set(params.flatMap((p) => p.names ?? [p.name]));
	for (const d of parameters) {
		const [pattern] = acorn.parseExpressionAt(`({ ${d.code} }) => 0`, 0, {
			ecmaVersion: 'latest',
		}).params;
		const written = [...assignedNames(pattern)].filter((n) => !own.has(n));
		if (written.length > 0) {
			throw new Error(
				`the default of a parameter assigns to ${written.join(', ')}, which is outside of the mixin (Pug writes it there): write it by hand`,
			);
		}
	}
	const declarations = readParams(parameters, [`(\n${body}\n);`, ...hoisted].join('\n'));
	// What the defaults of the parameters read, besides one another, comes from the props.
	const fromDefaults = new Set(
		declarations.flatMap((d) => [
			...freeStatement(
				acorn.parse(
					d.statement?.replaceAll('(props as any)', 'props') ??
						`const { ${d.code} } = 0;`,
					{ ecmaVersion: 'latest' },
				),
				[],
			),
		]),
	);
	fromDefaults.delete('props');
	for (const name of fromDefaults) ctx.used.add(name);
	// A name that only a declaration left out read is not taken from the props (the types
	// would call it unused). Without a declaration left out, `stillRead` is undefined.
	const needsExt = [...ctx.used].filter(
		(n) =>
			!ctx.declared.has(n) &&
			!GLOBALS.has(n) &&
			(stillRead === undefined || stillRead.has(n)),
	);
	const fromProps = needsExt.filter((n) => PROP_NAMES.has(n));
	const dataVars = needsExt.filter((n) => DATA_VARS.has(n));
	const external = needsExt.filter((n) => !PROP_NAMES.has(n) && !DATA_VARS.has(n));
	const lines = [''];
	// The body may assign to an argument (`- options = options || {}`): a `let` then.
	const isLet = (name) => ctx.assigned.has(name);
	// What a name that a piece renames must not be.
	const taken = new Set([
		...ctx.used,
		...ctx.declared,
		...needsExt,
		...params.flatMap((p) => p.names ?? [p.name]),
		'props',
		'_data',
		'_vars',
	]);
	// Only the names that it assigns to are `let` (`prefer-const` refuses the others in the
	// same declaration, and `--fix` cannot split it): one declaration for each run of the
	// same keyword, in the order of the names, as a default may read a name before it.
	const declare = (entries, source) => {
		const out = [];
		let run;
		for (const entry of entries) {
			if (entry.statement) {
				out.push({ line: entry.statement });
				run = undefined;
				continue;
			}
			const { kind, text, after } = entry.build(isLet, taken);
			if (run?.kind === kind && after.length === 0) run.texts.push(text);
			else {
				run = { kind, texts: [text] };
				out.push(run);
			}
			// What follows reads the declaration above: the next piece starts a new one.
			if (after.length > 0) {
				out.push(...after.map((line) => ({ line })));
				run = undefined;
			}
		}
		return out.map((o) =>
			o.line
				? `\t${o.line}`
				: `\t${o.kind} { ${typedPattern(o.texts.join(', '))} } = ${source};`,
		);
	};
	const plainUnit = (name, text) => ({
		build: () => ({ kind: declKind(isLet, [name]), text, after: [] }),
	});
	// A default that reads what the component takes from the props comes after that.
	const late = needsExt.some((n) => fromDefaults.has(n));
	if (!late) lines.push(...declare(declarations, 'props as any'));
	if (fromProps.length > 0)
		lines.push(`\tconst { ${fromProps.join(', ')} } = props as any;`);
	if (dataVars.length > 0) {
		lines.push('\tconst _data = (props as any).data;');
		for (const v of dataVars) lines.push(`\tconst ${v} = _data.${v};`);
	}
	if (external.length > 0) {
		// The spread of an `any` is an `any`: a cast to it is an error of
		// `no-unnecessary-type-assertion`.
		lines.push('\tconst _vars = { ...(props as any).meta, ...props };');
		lines.push(
			...declare(
				external.map((name) => plainUnit(name, name)),
				'_vars',
			),
		);
	}
	if (late) lines.push(...declare(declarations, 'props as any'));
	for (const h of hoisted) lines.push(`\t${h}`);
	lines.push(`\treturn (\n${body}\n\t);`);
	lines.push('}');
	// A parameter that is not read is an error of `noUnusedParameters`: its name starts
	// with an underscore then, which that option leaves alone.
	const reads = isIdentifierUsed(lines.join('\n'), 'props');
	lines[0] = `${exported} function ${name}(${reads ? '' : '_'}props: PageProps & Record<string, any>) {`;
	return lines.join('\n');
}

/**
 * The lines at the head of a module: its imports, and the helpers that it uses.
 * @param {...any} contexts those of the components of the module
 */
function importLines(...contexts) {
	// One line for each module, whatever the number of components in the file.
	const rt = new Set();
	const imports = new Map();
	const named = new Map();
	for (const ctx of contexts) {
		for (const n of ctx.rt) rt.add(n);
		for (const [name, spec] of ctx.imports) imports.set(name, spec);
		for (const [spec, names] of ctx.named) {
			const set = named.get(spec) ?? new Set();
			for (const n of names) set.add(n);
			named.set(spec, set);
		}
	}
	const entries = [];
	if (rt.size > 0) {
		entries.push({
			spec: 'kamado/jsx',
			line: `import { ${[...rt].join(', ')} } from 'kamado/jsx';`,
		});
	}
	for (const [name, spec] of imports)
		entries.push({ spec, line: `import ${name} from ${quoted(spec)};` });
	for (const [spec, names] of named) {
		if (names.size === 0) continue;
		const specifiers = [...names].map((name) => {
			const local = localName(contexts[0], spec, name);
			return local === name ? name : `${name} as ${local}`;
		});
		entries.push({
			spec,
			line: `import { ${specifiers.join(', ')} } from ${quoted(spec)};`,
		});
	}
	// PageProps comes from kamado/jsx; a type-only import sits with the other imports
	// (a declaration before them is an error of `import-x/order`).
	entries.push({
		spec: 'kamado/jsx',
		line: "import type { PageProps } from 'kamado/jsx';",
	});
	const head = orderImports(entries);
	for (const [used, helper] of [
		['usesEach', EACH_OF],
		['usesEscape', ESCAPE],
		['usesClasses', CLASSES],
		['usesStyle', STYLE],
		['usesRaw', RAW],
		['usesJson', JSON_OF],
	]) {
		if (!contexts.some((ctx) => ctx[used])) continue;
		if (head.length > 0) head.push('');
		head.push(helper);
	}
	return head;
}

/**
 * The mixins defined below the top of a file: inside a tag, a block, a branch or
 * another mixin. Each is a component of the module like a mixin at the top, and what it
 * reads of the scope around it comes with each call, which passes the names in scope there.
 * Each definition gets `around`: the names that the loops and the mixins around it declare.
 *
 * Why not where Pug defines it: Pug defines a mixin when the template reaches the
 * definition, so a call before it, or after a branch that was not taken, fails at the
 * render. The component exists in the whole module, so such a call renders it instead.
 * @param nodes
 */
function innerMixins(nodes) {
	const found = [];
	// The names of the `each` loops and of the mixins around the node being walked, which a
	// mixin defined there reads in Pug.
	const around = [];
	const walk = (n) => {
		const mark = around.length;
		if (n.type === 'Each') around.push(...[n.val, n.key].filter(Boolean));
		if (n.type === 'Mixin' && !n.call) {
			around.push(...mixinParams(n.args).flatMap((p) => p.names ?? [p.name]));
			around.push(...declaredNames(n.block.nodes));
		}
		// A named block of a page that extends a layout holds its nodes itself.
		const children = [
			n.block,
			n.consequent,
			n.alternate,
			Array.isArray(n.nodes) ? n : null,
		];
		for (const child of children) {
			if (!child) continue;
			if (!Array.isArray(child.nodes)) {
				// The `alternate` of an `else if` is the next `Conditional`, not a block.
				walk(child);
				continue;
			}
			for (const c of child.nodes) {
				if (c.type === 'Mixin' && !c.call) {
					c.around = [...around];
					found.push(c);
				}
				walk(c);
			}
		}
		around.length = mark;
	};
	for (const n of nodes) walk(n);
	return found;
}

/**
 * Stops on a mixin defined below the top that writes a variable of the scope around it
 * (`- n++`, `- n = 1` of a name it does not declare). Pug writes the variable around it;
 * the component gets a copy through its props, so the write would not reach the rest.
 * @param def
 * @param ctx - The context the mixin was converted in
 */
function assertNoOuterWrites(def, ctx) {
	const written = [
		...ctx.undeclared,
		...[...ctx.assigned].filter((n) => !ctx.declared.has(n) && !ctx.loopVars.has(n)),
	];
	if (written.length > 0) {
		throw new Error(
			`the mixin ${def.name} assigns to ${[...new Set(written)].join(', ')}, which it does not declare (Pug writes it outside of the mixin): write it by hand`,
		);
	}
}

/**
 * Stops on a mixin defined below the top that reads a name that an `each` around one of
 * its calls declares too. Pug reads the variable of the scope where the mixin is defined;
 * the call would pass the variable of the loop.
 * @param def
 * @param entry - The mixin as `ctx.mixins` has it, with the names of the loops around its calls
 * @param reads - What the component of the mixin reads from its props
 */
function assertNoHiddenReads(def, entry, reads) {
	const hidden = [...(entry?.loopsAround ?? [])].filter((n) => reads.has(n));
	if (hidden.length > 0) {
		throw new Error(
			`the mixin ${def.name} reads ${hidden.join(', ')}, which a loop around a call of it declares too (Pug reads the one where the mixin is defined): write it by hand`,
		);
	}
}

/**
 * Stops on two mixins of one file that would be one component, and on a mixin that takes
 * the name of a component of the file itself.
 * @param defs
 * @param inner - Those of `defs` defined below the top
 * @param file
 * @param taken the names of the components that the module of the file declares
 */
function assertOneOfEach(defs, inner, file, taken) {
	const own = componentNames(file);
	for (const def of defs) {
		const name = component(def.name);
		if (taken.includes(name) || (inner.includes(def) && own.has(name))) {
			throw new Error(
				`the mixin ${def.name} takes the name of a component of the file (${component(def.name)}): write it by hand`,
			);
		}
	}
	const seen = new Set();
	for (const def of defs) {
		if (seen.has(component(def.name))) {
			throw new Error(
				`the mixin ${def.name} is defined twice in the file: write it by hand`,
			);
		}
		seen.add(component(def.name));
	}
}

/**
 * Converts a file, once: a later reference gets what was kept, or the same failure.
 * @param path_ the file, relative or absolute
 */
function convertFile(path_) {
	// One key for one file, whichever way it is named (relative or through `include`).
	const file = path.resolve(path_);
	if (failed.has(file)) throw failed.get(file);
	if (converted.has(file)) return converted.get(file);
	// `mixins` is what a file that includes this one imports, `reachable` every mixin
	// that a call after it can name, `declares` what its template declares.
	const info = { mixins: [] };
	converted.set(file, info);
	try {
		convertSource(file, info);
	} catch (error) {
		converted.delete(file);
		failed.set(file, error);
		throw error;
	}
	return info;
}

/**
 * The names that the code of a template declares or assigns (`p= n++` too), besides what the
 * bodies of its mixins do (those are local to the mixin).
 * @param nodes
 * @param out
 */
function declaredNames(nodes, out = new Set()) {
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Mixin' && !n.call) return;
		if (n.type === 'Code' && !n.buffer) {
			let program;
			try {
				program = acorn.parse(mapExpr(n.val), { ecmaVersion: 'latest' });
			} catch {
				// Code that does not parse stops the conversion where it is converted.
				return;
			}
			for (const name of assignedNames(program)) out.add(name);
			for (const st of program.body) {
				if (st.type === 'FunctionDeclaration') out.add(st.id.name);
				for (const d of st.declarations ?? []) {
					for (const name of bindingNames(d.id)) out.add(name);
				}
			}
			return;
		}
		for (const code of codeOf(n)) assignedNames(expressionTree(code), out);
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	return out;
}

// The methods that only read the value they are called on: a value that nothing else
// changes stays a constant of the module when one of them is called.
const PURE_METHODS = new Set(
	'at charAt concat endsWith every filter find findIndex findLast flat flatMap forEach includes indexOf join lastIndexOf map padEnd padStart reduce replace replaceAll slice some split startsWith substring toFixed toLocaleString toLowerCase toString toUpperCase trim'.split(
		' ',
	),
);

/**
 * The names whose value a template changes after it declares them: assigned, updated,
 * declared again, or called on with a method that may write (`list.push(x)`). A component
 * of the module cannot keep one as a constant.
 * @param nodes
 */
function changedNames(nodes) {
	const changed = new Set();
	const declared = new Set();
	const rootOf = (node) =>
		node?.type === 'MemberExpression' ? rootOf(node.object) : node;
	const visit = (node) => {
		if (!node || typeof node.type !== 'string') return;
		if (node.type === 'VariableDeclarator') {
			for (const name of bindingNames(node.id)) {
				if (declared.has(name)) changed.add(name);
				declared.add(name);
			}
		}
		let target;
		if (node.type === 'AssignmentExpression') {
			target = node.left;
			// `[a, b] = [b, a]` writes each name of the pattern.
			for (const name of bindingNames(node.left)) changed.add(name);
		} else if (node.type === 'UpdateExpression') target = node.argument;
		else if (node.type === 'UnaryExpression' && node.operator === 'delete') {
			target = node.argument;
		} else if (
			node.type === 'CallExpression' &&
			node.callee.type === 'MemberExpression'
		) {
			const { object, property } = node.callee;
			if (object.name === 'Object' && property.name === 'assign') {
				target = node.arguments[0];
			} else if (!PURE_METHODS.has(property.name)) target = object;
		}
		const root = rootOf(target);
		if (root?.type === 'Identifier') changed.add(root.name);
		for (const value of Object.values(node)) {
			if (Array.isArray(value)) for (const v of value) visit(v);
			else if (value && typeof value === 'object') visit(value);
		}
	};
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Code' && !n.buffer) {
			try {
				visit(acorn.parse(mapExpr(n.val), { ecmaVersion: 'latest' }));
			} catch {
				// Code that does not parse stops the conversion where it is converted.
			}
		} else {
			for (const code of codeOf(n)) visit(expressionTree(mapExpr(code)));
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	return changed;
}

/**
 * What a file declares at its top level (`- const X = ...`), as constants of its module,
 * which every mixin of it sees. Code that reads what a page passes cannot be one: it is
 * left to the reader.
 * @param file
 * @param ast
 * @param contexts receives what the code needs of the runtime (`html()`, `formatDate()`)
 * @param excluded names that are not constants
 * @param warn whether to warn of the code that is left out
 */
function moduleConstants(file, ast, contexts, excluded = new Set(), warn = true) {
	const constants = new Set();
	const constantCode = [];
	for (const n of ast.nodes) {
		if (n.type !== 'Code' || n.buffer || !declaresOnly(n.val)) continue;
		const read = newContext(file);
		for (const name of constants) read.declared.add(name);
		const code = useStmt(n.val, read);
		// `props` is a global of the component, and `block` and `locals` are written as
		// reads of it: none of them exists at the top of the module.
		const unknown = [...read.used].filter(
			(u) => !read.declared.has(u) && (!GLOBALS.has(u) || u === 'props'),
		);
		if (unknown.length > 0) {
			const here = declaredNames(ast.nodes);
			const why = unknown.every((name) => here.has(name))
				? 'which is not a constant of the module'
				: 'which only a page gives';
			if (warn)
				warnings.add(
					`${path.relative(srcRoot, file)}: the code at the top of a file of mixins reads ${unknown.join(', ')}, ${why}: it is not written; write it by hand`,
				);
			continue;
		}
		const names = [...read.declared].filter((name) => !constants.has(name));
		if (names.some((name) => excluded.has(name))) continue;
		constantCode.push({ code, names });
		for (const name of names) constants.add(name);
		contexts.push(read);
	}
	fileConstants.set(file, constants);
	fileConstantCode.set(file, constantCode);
	return { constants, constantCode };
}

/**
 * The constants of the module that a text reads, and those that only another one reads,
 * in the order of the template. A constant that no mixin reads is not written at the top
 * of the module (the types would call it unused); the body declares its own.
 * @param constantCode
 * @param text
 */
function usedConstants(constantCode, text) {
	const used = [];
	let reachable = text;
	for (let grew = true; grew;) {
		grew = false;
		for (const constant of constantCode) {
			if (
				!used.includes(constant) &&
				constant.names.some((name) => isIdentifierUsed(reachable, name))
			) {
				used.push(constant);
				reachable += `\n${constant.code}`;
				grew = true;
			}
		}
	}
	used.sort((a, b) => constantCode.indexOf(a) - constantCode.indexOf(b));
	return used.map(({ code }) => `${code}\n\n`).join('');
}

/**
 * Keeps what the component of a mixin or of a body reads, for `assertPassable`.
 * @param ctx
 * @param text the text of the component
 * @param params the parameters of the mixin, whose defaults read names too
 */
function recordReads(ctx, text, params = []) {
	const reads = new Set(ctx.used);
	for (const p of params) {
		if (p.init) for (const name of free(mapExpr(p.init), [])) reads.add(name);
	}
	unitReads.set(ctx.unit, { file: ctx.file, text, reads });
}

// How each definition takes its parameters (`settleParams`).
const paramsOf = new WeakMap();

/**
 * What the files that the nodes include give a call: their mixins and what those reach.
 * @param nodes
 * @param file the file the nodes are of
 * @param out name -> mixin
 */
function includedMixins(nodes, file, out = new Map()) {
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Include') {
			const info = convertFile(includedFile(n, file));
			const given = [...info.mixins.map((m) => [m.name, m]), ...(info.reachable ?? [])];
			for (const [name, m] of given) if (!out.has(name)) out.set(name, m);
			return;
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	return out;
}

/**
 * The mixins that the nodes call, also through what those call and through the files that
 * they include.
 * @param nodes
 * @param file the file the nodes are of
 * @param mixins the mixins a call may name
 * @param out definition -> mixin
 * @param seen the included files that were looked at
 */
function reachedMixins(nodes, file, mixins, out = new Map(), seen = new Set()) {
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Include') {
			const abs = includedFile(n, file);
			if (seen.has(abs)) return;
			seen.add(abs);
			const info = convertFile(abs);
			const there = new Map([...mixins, ...(info.reachable ?? [])]);
			reachedMixins(info.ast?.nodes ?? [], abs, there, out, seen);
			return;
		}
		if (n.type === 'Mixin') {
			// A definition runs where it is called.
			if (!n.call) return;
			const called = mixins.get(component(n.name));
			if (called?.def && !out.has(called.def)) {
				out.set(called.def, called);
				const there = new Map([
					...mixins,
					...(converted.get(called.file)?.reachable ?? []),
				]);
				reachedMixins(called.def.block?.nodes ?? [], called.file, there, out, seen);
			}
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	return out;
}

/**
 * Tells which names a mixin that a definition calls, also through others, reads as the
 * template has them: not as the definition does, inside of which it is not defined.
 * @param def
 * @param file
 * @param mixins the mixins a call may name
 * @returns name -> whether one does
 */
function templateReads(def, file, mixins) {
	const body = def.block?.nodes ?? [];
	const inside = includedMixins(body, file);
	const outside = [...reachedMixins(body, file, mixins).values()].filter(
		(m) => !inside.has(m.name),
	);
	return (name) =>
		outside.some(
			(m) =>
				!m.def.around?.includes(name) &&
				!m.params.some((p) => declaresParam(p, name)) &&
				readsName(m.def.block?.nodes ?? [], name, m.file, new Map()),
		);
}

/**
 * The positions of the parameters of a mixin that cannot be props under their own names.
 * Why: a call spreads the props of its caller, so a prop named after a parameter reaches the
 * mixins that the body calls, which read the variable of the template under that name
 * (Pug's parameters are of the mixin alone). A key of `PageProps` is one too.
 * @param mixin
 * @param mixin.def
 * @param mixin.file
 * @param mixins the mixins a call of the body may name
 */
function separatedParams({ def, file }, mixins) {
	const body = def.block?.nodes ?? [];
	const out = new Set();
	const params = mixinParams(def.args);
	if (params.length === 0) return out;
	const readByTemplate = templateReads(def, file, mixins);
	// A given object may have keys besides those of the pattern, which a spread would put
	// over the values of the template.
	const outside = params.some((p) => p.keys) && readsOutside(def, file, mixins);
	for (const [i, p] of params.entries()) {
		const names = p.names ?? [p.name];
		const keys = p.keys ?? [];
		if (
			(p.keys !== undefined && outside) ||
			[...names, ...keys].some((n) => RESERVED_PROPS.has(n) || readByTemplate(n)) ||
			// A key that binds another name leaves the name of the key to the template.
			keys.some((k) => !names.includes(k) && readsName(body, k, file, mixins))
		) {
			out.add(i);
		}
	}
	return out;
}

/**
 * The pieces of code that a node itself reads.
 * @param n
 */
function codeOf(n) {
	const out = [n.test, n.obj];
	if (n.expr !== 'default') out.push(n.expr);
	if (n.type === 'Code') out.push(n.val);
	if (n.type === 'Mixin' && n.call && n.args) out.push(`[${n.args}]`);
	for (const a of n.attrs ?? []) out.push(a.val);
	return out.filter((code) => typeof code === 'string');
}

/**
 * The names that the code below the nodes reads, and of the files that they include.
 * @param nodes
 * @param file the file the nodes are of
 * @param [options]
 * @param [options.follow] whether to read the included files
 * @param [options.out]
 */
function namesReadBelow(nodes, file, { follow = true, out = new Set() } = {}) {
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Include') {
			if (!follow) return;
			const abs = includedFile(n, file);
			namesReadBelow(convertFile(abs).ast?.nodes ?? [], abs, { out });
			return;
		}
		if (n.type === 'Mixin' && !n.call) return;
		for (const code of codeOf(n)) for (const name of namesIn(code)) out.add(name);
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	return out;
}

/**
 * Whether the template of a definition, and of what it calls, reads a variable besides
 * those that the definition declares.
 * @param def
 * @param file
 * @param mixins the mixins a call may name
 */
function readsOutside(def, file, mixins) {
	const body = def.block?.nodes ?? [];
	const own = new Set([
		...mixinParams(def.args).flatMap((p) => p.names ?? [p.name]),
		...declaredNames(body),
		'props',
	]);
	const names = namesReadBelow(body, file);
	for (const m of reachedMixins(body, file, mixins).values()) {
		namesReadBelow(m.def.block?.nodes ?? [], m.file, names);
	}
	return [...names].some((name) => !own.has(name) && !GLOBALS.has(name));
}

/**
 * Whether the template of the nodes writes the block of the mixin that they are of.
 * @param nodes
 * @param file the file the nodes are of
 */
function writesBlock(nodes, file) {
	const inCode = (code) =>
		typeof code === 'string' && /(?<![.\w$])block(?![\w$])/.test(code);
	const walk = (n) => {
		if (!n || typeof n !== 'object') return false;
		if (Array.isArray(n)) return n.some(walk);
		if (n.type === 'MixinBlock') return true;
		if (n.type === 'Include') {
			const abs = includedFile(n, file);
			return writesBlock(convertFile(abs).ast?.nodes ?? [], abs);
		}
		if (n.type === 'Mixin' && !n.call) return false;
		if ([n.test, n.obj, n.type === 'Code' ? n.val : n.args].some(inCode)) return true;
		if ((n.attrs ?? []).some((a) => inCode(a.val))) return true;
		return ['block', 'consequent', 'alternate', 'nodes'].some((key) => walk(n[key]));
	};
	return walk(nodes);
}

/**
 * Whether the nodes write something where they are. A file of mixins alone does not.
 * @param nodes
 * @param file the file the nodes are of
 */
function writesMarkup(nodes, file) {
	return nodes.some((n) => {
		if (n.type === 'Mixin' && !n.call) return false;
		if (n.type === 'Code' && !n.buffer) return false;
		if (n.type !== 'Include') return true;
		const abs = includedFile(n, file);
		return writesMarkup(convertFile(abs).ast?.nodes ?? [], abs);
	});
}

/**
 * Whether the value of an expression is known without running it.
 * @param node
 */
function isLiteral(node) {
	switch (node?.type) {
		case 'Literal': {
			return true;
		}
		case 'UnaryExpression': {
			return node.operator === '-' && isLiteral(node.argument);
		}
		case 'ArrayExpression': {
			return node.elements.every(isLiteral);
		}
		case 'ObjectExpression': {
			return node.properties.every((p) => !p.computed && isLiteral(p.value));
		}
		default: {
			return false;
		}
	}
}

// The methods that change the value they are called on.
const MUTATORS = new Set([
	'push',
	'pop',
	'shift',
	'unshift',
	'splice',
	'sort',
	'reverse',
	'fill',
	'copyWithin',
	'set',
	'add',
	'delete',
	'clear',
]);

/**
 * The names whose value a piece of code changes, whether or not it declares them.
 *
 * It asks for a method that is known to write, where `changedNames` asks for one that is
 * known to only read: this is asked of values that are literals, whose methods are those of
 * the language, and that one of any value, whose own methods may write.
 * @param node
 * @param out
 */
function mutatedNames(node, out = new Set()) {
	if (!node || typeof node.type !== 'string') return out;
	const rootOf = (target) =>
		target?.type === 'MemberExpression' ? rootOf(target.object) : target;
	const { callee } = node;
	let target;
	if (node.type === 'AssignmentExpression') target = node.left;
	else if (node.type === 'UpdateExpression') target = node.argument;
	else if (node.type === 'UnaryExpression' && node.operator === 'delete') {
		target = node.argument;
	} else if (node.type === 'CallExpression' && callee.type === 'MemberExpression') {
		if (callee.object.name === 'Object' && callee.property.name === 'assign') {
			target = node.arguments[0];
		} else if (MUTATORS.has(callee.property.name)) {
			target = callee.object;
		}
	}
	const root = rootOf(target);
	if (root?.type === 'Identifier') out.add(root.name);
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) for (const v of value) mutatedNames(v, out);
		else if (value && typeof value === 'object') mutatedNames(value, out);
	}
	return out;
}

/**
 * The names that the functions inside of a node bind: a write to one stays in the function.
 * @param node
 * @param out
 */
function boundByFunctions(node, out = new Set()) {
	if (!node || typeof node.type !== 'string') return out;
	if (/Function/.test(node.type)) {
		for (const param of node.params) {
			for (const name of bindingNames(param)) out.add(name);
		}
		for (const name of hoistedNames(node.body)) out.add(name);
	}
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) for (const v of value) boundByFunctions(v, out);
		else if (value && typeof value === 'object') boundByFunctions(value, out);
	}
	return out;
}

/**
 * The names that `var` and `function` declare in the scope that the node is in, however
 * deep in its blocks. The functions inside keep their own.
 * @param node
 * @param out
 */
function hoistedNames(node, out = new Set()) {
	if (!node || typeof node.type !== 'string') return out;
	if (node.type === 'FunctionDeclaration') {
		out.add(node.id.name);
		return out;
	}
	if (/Function/.test(node.type)) return out;
	if (node.type === 'VariableDeclaration' && node.kind === 'var') {
		for (const d of node.declarations) {
			for (const name of bindingNames(d.id)) out.add(name);
		}
	}
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) for (const v of value) hoistedNames(v, out);
		else if (value && typeof value === 'object') hoistedNames(value, out);
	}
	return out;
}

/**
 * The names that a function inside of a node writes besides its own: when it runs is not
 * known.
 * @param node
 * @param out
 */
function writtenByFunctions(node, out = new Set()) {
	if (!node || typeof node.type !== 'string') return out;
	if (/Function/.test(node.type)) {
		const own = boundByFunctions(node);
		for (const name of [...assignedNames(node.body), ...mutatedNames(node.body)]) {
			if (!own.has(name)) out.add(name);
		}
		return out;
	}
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) for (const v of value) writtenByFunctions(v, out);
		else if (value && typeof value === 'object') writtenByFunctions(value, out);
	}
	return out;
}

// The methods and the functions of the language that keep nothing of what they are given.
const KEEPS_NOTHING = new Set(
	'JSON Math Number String Boolean parseInt parseFloat encodeURI encodeURIComponent Object.keys Object.values Object.entries Object.hasOwn Array.isArray'.split(
		' ',
	),
);

/**
 * Whether a call leaves what it is given with nobody else.
 * @param callee
 */
function keepsNothing(callee) {
	if (callee.type === 'Identifier') return KEEPS_NOTHING.has(callee.name);
	if (callee.type !== 'MemberExpression' || callee.computed) return false;
	const { object, property } = callee;
	return (
		KEEPS_NOTHING.has(object.name) || KEEPS_NOTHING.has(`${object.name}.${property.name}`)
	);
}

/**
 * The variables whose value itself the code hands on (an argument, another name, an
 * element of a list): who holds it may change it. A read of a part of it (`a.length`) does
 * not count.
 * @param node
 * @param kept whether the value of the node may be kept
 * @param out
 */
function handedOn(node, kept = false, out = new Set()) {
	if (!node || typeof node.type !== 'string') return out;
	const visit = (child, keeps) => {
		if (Array.isArray(child)) for (const one of child) handedOn(one, keeps, out);
		else handedOn(child, keeps, out);
	};
	switch (node.type) {
		case 'Identifier': {
			if (kept) out.add(node.name);
			break;
		}
		case 'MemberExpression': {
			visit(node.object, false);
			if (node.computed) visit(node.property, false);
			break;
		}
		case 'CallExpression':
		case 'NewExpression': {
			visit(node.callee, false);
			visit(node.arguments, !keepsNothing(node.callee));
			break;
		}
		case 'AssignmentExpression': {
			visit(node.right, true);
			break;
		}
		case 'VariableDeclarator': {
			visit(node.init, true);
			break;
		}
		case 'ReturnStatement': {
			visit(node.argument, true);
			break;
		}
		case 'Property': {
			visit(node.value, kept);
			break;
		}
		case 'ConditionalExpression': {
			visit(node.test, false);
			visit(node.consequent, kept);
			visit(node.alternate, kept);
			break;
		}
		default: {
			for (const value of Object.values(node)) {
				if (value && typeof value === 'object') visit(value, kept);
			}
		}
	}
	return out;
}

/**
 * The syntax tree of an expression of Pug, or `undefined` for one that does not parse (it
 * stops the conversion where it is converted).
 * @param code
 */
function expressionTree(code) {
	try {
		return acorn.parseExpressionAt(`(${code})`, 0, { ecmaVersion: 'latest' });
	} catch {
		return;
	}
}

/**
 * What an included file leaves in the variables of the file that includes it: Pug puts the
 * file in place, so what it declares or changes is the includer's too. The file and what
 * it includes are read in the order of the template, the last write winning. It also tells
 * what a layout leaves to the page that extends it.
 * @param file the included file
 * @param [options]
 * @param [options.replaced] the blocks of a layout that the page replaces: they do not run
 * @param [options.layout] whether the file is a layout. An included file that extends one
 * is put together by Pug in another order than it is read here, so nothing of it is known
 * @param [options.nodes] those of the file, for one that is being converted
 * @returns `values`: name -> the value it holds afterwards, or `null` for one that is not
 * known without running the file; `declares`: the names that the file declares itself;
 * `writes`: name -> every write of it in order, as the file that writes (or the words for
 * a mixin of it) and the value
 */
function leftBehind(file, { replaced, layout, nodes } = {}) {
	const values = new Map();
	const writes = new Map();
	let writer = file;
	const declares = new Set();
	// The names that hold a list or an object, which who else holds it may change.
	const held = new Set();
	// The names that a function writes.
	const unsettled = new Set();
	// name -> the file of the mixin that writes it
	const writtenByMixins = new Map();
	let called = false;
	const write = (name, value, composite = false) => {
		const known = unsettled.has(name) ? null : value;
		values.set(name, known);
		writes.set(name, [...(writes.get(name) ?? []), { from: writer, value: known }]);
		if (composite) held.add(name);
		else held.delete(name);
	};
	const lose = (names, local) => {
		for (const name of names) {
			if (!local?.has(name)) write(name, null);
		}
	};
	const escape = (node, kept, local) => {
		lose(
			[...handedOn(node, kept)].filter((name) => held.has(name)),
			local,
		);
	};
	// `conditional`: below a condition or a loop. `local`: what the function of a loop or
	// of a block declares, which is gone after it.
	const statement = (st, code, conditional, local) => {
		const literal = (init) =>
			!conditional && isLiteral(init) ? code.slice(init.start, init.end) : null;
		const composite = (init) => /^(?:Array|Object)Expression$/.test(init?.type ?? '');
		for (const name of writtenByFunctions(st)) {
			if (local?.has(name)) continue;
			unsettled.add(name);
			write(name, null);
		}
		escape(st, false, local);
		const e = st.expression;
		if (st.type === 'VariableDeclaration') {
			for (const d of st.declarations) {
				lose(mutatedNames(d.init), local);
				for (const name of bindingNames(d.id)) {
					if (local) local.add(name);
					else {
						declares.add(name);
						write(
							name,
							d.id.type === 'Identifier' ? literal(d.init) : null,
							composite(d.init),
						);
					}
				}
			}
		} else if (
			e?.type === 'AssignmentExpression' &&
			e.operator === '=' &&
			e.left.type === 'Identifier'
		) {
			lose(mutatedNames(e.right), local);
			if (!local?.has(e.left.name)) {
				write(e.left.name, literal(e.right), composite(e.right));
			}
		} else {
			for (const name of hoistedNames(st)) {
				if (local) local.add(name);
				else {
					declares.add(name);
					write(name, null);
				}
			}
			lose(mutatedNames(st), local);
			lose(assignedNames(st), local);
		}
	};
	const writesOfMixin = (mixin, from) => {
		const own = new Set(mixinParams(mixin.args).flatMap((p) => p.names ?? [p.name]));
		const written = new Set();
		const walk = (n) => {
			if (!n || typeof n !== 'object') return;
			if (Array.isArray(n)) {
				for (const c of n) walk(c);
				return;
			}
			if (n.type === 'Code' && !n.buffer) {
				let program;
				try {
					program = acorn.parse(n.val, { ecmaVersion: 'latest' });
				} catch {
					return;
				}
				for (const name of hoistedNames(program)) own.add(name);
				for (const name of [...assignedNames(program), ...mutatedNames(program)]) {
					written.add(name);
				}
			} else {
				for (const code of codeOf(n)) {
					const tree = expressionTree(code);
					for (const name of [...assignedNames(tree), ...mutatedNames(tree)]) {
						written.add(name);
					}
				}
			}
			for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
		};
		walk(mixin.block);
		for (const name of written) if (!own.has(name)) writtenByMixins.set(name, from);
	};
	const walk = (n, from, conditional, local) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c, from, conditional, local);
			return;
		}
		// What `carryIncluded` wrote repeats what the walk reads in the files themselves.
		if (n.synthetic) return;
		// The body of a mixin runs where it is called.
		if (n.type === 'Mixin' && !n.call) {
			writesOfMixin(n, from);
			return;
		}
		if (n.type === 'Mixin') called = true;
		if (n.type === 'NamedBlock' && replaced?.has(n.name)) return;
		if (n.type === 'Include' || n.type === 'Extends') {
			const abs = includedFile(n, from);
			walk(convertFile(abs).ast?.nodes ?? [], abs, conditional, local);
			return;
		}
		writer = from;
		if (n.type === 'Code' && !n.buffer) {
			// As the file wrote it, which `orderDeclarations` may have written again.
			const source = n.written ?? n.val;
			let program;
			try {
				program = acorn.parse(source, { ecmaVersion: 'latest' });
			} catch {
				// Code that does not parse stops the conversion of its file.
				return;
			}
			for (const st of program.body) statement(st, source, conditional, local);
		} else {
			// `p= n++` writes too.
			for (const code of codeOf(n)) {
				const tree = expressionTree(code);
				lose(assignedNames(tree), local);
				lose(mutatedNames(tree), local);
				escape(tree, false, local);
			}
		}
		const branch = ['Conditional', 'Case', 'When', 'Each'].includes(n.type);
		const scope = n.type === 'Each' || n.type === 'Mixin' ? new Set() : local;
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) {
			walk(n[key], from, conditional || branch || n.type === 'Mixin', scope);
		}
	};
	const all = nodes ?? convertFile(file).ast?.nodes ?? [];
	walk(all, file, !layout && all.some((n) => n.type === 'Extends'));
	if (called) {
		for (const [name, from] of writtenByMixins) {
			writer = `a mixin of ${path.relative(srcRoot, from)}`;
			write(name, null);
		}
	}
	return { values, declares, writes };
}

/**
 * The names that the bodies of the mixins of a file, and of what it includes, read and do
 * not declare.
 * @param nodes
 * @param file
 * @param [options]
 * @param [options.follow] whether to take the mixins of the included files too
 * @param [options.out]
 */
function namesReadByMixins(nodes, file, { follow = true, out = new Set() } = {}) {
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Include') {
			if (!follow) return;
			const abs = includedFile(n, file);
			namesReadByMixins(convertFile(abs).ast?.nodes ?? [], abs, { out });
			return;
		}
		if (n.type === 'Mixin' && !n.call) {
			const own = declaredNames(n.block.nodes);
			if (n.args?.trim()) {
				const head = `(${n.args}) => 0`;
				const { params } = acorn.parseExpressionAt(head, 0, { ecmaVersion: 'latest' });
				for (const param of params) {
					for (const name of bindingNames(
						param.type === 'RestElement' ? param.argument : param,
					)) {
						own.add(name);
					}
				}
			}
			for (const name of namesReadBelow(n.block.nodes, file)) {
				if (!own.has(name)) out.add(name);
			}
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	return out;
}

/**
 * The names of the template that the mixins of a file, and of what it includes, take from
 * their calls: those that they read, without the constants of their modules.
 * @param file
 * @param out
 */
function takenFromCalls(file, out = new Set()) {
	const nodes = convertFile(file).ast?.nodes ?? [];
	for (const name of namesReadByMixins(nodes, file, { follow: false })) {
		if (!fileConstants.get(file)?.has(name)) out.add(name);
	}
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Include') takenFromCalls(includedFile(n, file), out);
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	return out;
}

/**
 * A line of Pug code that is not in the source.
 * @param at the node it is written for
 * @param val
 */
function codeNode(at, val) {
	return {
		type: 'Code',
		val,
		buffer: false,
		mustEscape: false,
		isInline: false,
		line: at.line,
		column: at.column,
		filename: at.filename,
		synthetic: true,
	};
}

/**
 * Writes after each `include` what the included file leaves in the variables, since the
 * component of that file gives none of it back. Only a name that is read after the include
 * is written: an unused one would be an error of the types.
 * @param nodes
 * @param file
 * @param writesMarkupHere whether the file is a template, not a file of mixins alone
 * @returns the names that an included file leaves with a value that is not written, which
 * a mixin of it may read (`assertSettled`)
 */
function carryIncluded(nodes, file, writesMarkupHere) {
	// The includes, the reads and the mixin calls, in the order of the template.
	const events = [];
	// `scopes`: the functions of their own around (a mixin, a loop, the block of a call), each
	// as the names that it has already. `loop`: the outermost loop around.
	const walk = (n, list, scopes, loop) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c, n, scopes, loop);
			return;
		}
		if (n.type === 'Include') {
			const include = {
				node: n,
				list,
				scope: scopes.at(-1),
				loop,
				file: includedFile(n, file),
			};
			events.push({ include, scopes, loop });
			return;
		}
		for (const code of codeOf(n)) events.push({ names: namesIn(code), scopes, loop });
		if (n.type === 'Mixin' && n.call) events.push({ call: true, scopes, loop });
		let inner = scopes;
		let around = loop;
		if (n.type === 'Each') {
			inner = [...scopes, new Set([n.val, n.key, ...declaredNames(n.block.nodes)])];
			around = loop ?? n;
		} else if (n.type === 'Mixin') {
			const given = n.call ? [] : mixinParams(n.args);
			const names = [
				...given.flatMap((p) => p.names ?? [p.name]),
				...declaredNames(n.block?.nodes ?? []),
			];
			inner = [...scopes, new Set(names)];
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) {
			walk(n[key], list, inner, around);
		}
	};
	walk(nodes, nodes, writesMarkupHere ? [] : [new Set()]);
	const includes = events.filter((e) => e.include).map((e) => e.include);
	const unsettled = new Set();
	if (includes.length === 0) return unsettled;
	const ownMixins = namesReadByMixins(nodes, file, { follow: false });
	for (const include of includes) {
		const ast = convertFile(include.file).ast?.nodes ?? [];
		const left = leftBehind(include.file);
		include.declared = left.values;
		include.declares = left.declares;
		const passed = (names) => [...names].filter((name) => !include.declared.has(name));
		include.reads = passed(namesReadBelow(ast, include.file));
		include.mixinReads = takenFromCalls(include.file);
	}
	const added = [];
	for (const [at, { include }] of events.entries()) {
		if (!include) continue;
		const later = events.slice(at + 1);
		const before = include.loop
			? events.slice(0, at).filter((e) => e.loop === include.loop)
			: [];
		const lines = [];
		for (const [name, value] of include.declared) {
			// A name that the function around does not have yet is declared in it, where only
			// what is in the function reads it: a mixin has the variable of the template.
			const own =
				include.scope !== undefined &&
				include.declares.has(name) &&
				!include.scope.has(name);
			const after = own ? later.filter((e) => e.scopes.includes(include.scope)) : later;
			const called = !own && after.some((e) => e.call);
			// By the template, a later include or a mixin of the file.
			const read =
				after.some((e) => e.names?.has(name) || e.include?.reads.includes(name)) ||
				(called && ownMixins.has(name));
			// Pug keeps the variable of a loop for the next turn, which reads it before the
			// include; each turn of the component has its own.
			if (include.declares.has(name) && before.some((e) => e.names?.has(name))) {
				throw new Error(
					`${name} is read in a loop before the include that declares it: write it by hand`,
				);
			}
			if (value === null) {
				if (!read) {
					unsettled.add(name);
					continue;
				}
				throw new Error(
					`${name} is declared by an included file and read after it, which the component cannot get: write it by hand`,
				);
			}
			// A constant of the module of a mixin is read without being passed.
			const byMixin = called && includes.some((other) => other.mixinReads.has(name));
			if (read || byMixin) {
				// A name that the function has already, and one that the file only assigns,
				// are written where they are.
				lines.push(`${own ? 'var ' : ''}${name} = ${value}`);
			} else if (own) unsettled.add(name);
		}
		if (lines.length > 0) added.push({ include, val: lines.join('\n') });
	}
	for (const { include, val } of added) {
		const { list, node } = include;
		list.splice(list.indexOf(node) + 1, 0, codeNode(node, val));
	}
	return unsettled;
}

/**
 * The nodes below the nodes that are in the same function of Pug: not those of a mixin, of
 * a loop, or of the block of a call.
 * @param nodes
 * @param visit gets each `Code` and the branches (of an `if`, a `case`) around it
 */
function eachCodeOf(nodes, visit) {
	const walk = (n, branches) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c, branches);
			return;
		}
		if (n.type === 'Mixin' || n.type === 'Each') return;
		if (n.type === 'Code' && !n.buffer) visit(n, branches);
		const parts = n.type === 'Conditional' || n.type === 'When';
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) {
			if (n[key]) walk(n[key], parts ? [...branches, n[key]] : branches);
		}
	};
	walk(nodes, []);
}

/**
 * The names that a function of Pug declares with `var` in a branch and again outside of
 * that branch: it is one variable in Pug, and one of each branch in a component.
 * @param nodes those of the function
 */
function declaredApart(nodes) {
	const first = new Map();
	const apart = new Set();
	eachCodeOf(nodes, (n, branches) => {
		let program;
		try {
			program = acorn.parse(n.val, { ecmaVersion: 'latest' });
		} catch {
			// Code that does not parse stops the conversion where it is converted.
			return;
		}
		for (const st of program.body) {
			if (st.type !== 'VariableDeclaration' || st.kind !== 'var') continue;
			for (const name of st.declarations.flatMap((d) => bindingNames(d.id))) {
				const around = first.get(name);
				if (around === undefined) first.set(name, branches);
				else if (!around.every((branch, i) => branch === branches[i])) apart.add(name);
			}
		}
	});
	return apart;
}

/**
 * Whether the nodes give a name a value before they read it, in every branch: a turn of a
 * loop then reads nothing that the turn before left in it.
 * @param nodes
 * @param name
 * @param file
 */
function settles(nodes, name, file) {
	const gives = (n) => {
		if (n.type === 'Code' && !n.buffer) {
			return declaredNames([n]).has(name) && !readFirst([n], file).has(name);
		}
		if (n.type === 'Conditional') {
			return (
				!namesIn(n.test).has(name) &&
				settles(n.consequent.nodes, name, file) &&
				settles(branchOf(n.alternate), name, file)
			);
		}
		if (n.type === 'Case') {
			const whens = n.block.nodes;
			return (
				!namesIn(n.expr).has(name) &&
				whens.some((w) => w.expr === 'default') &&
				whens.every((w) => !w.block || settles(w.block.nodes, name, file))
			);
		}
		return false;
	};
	const at = nodes.findIndex(
		(n) =>
			gives(n) || namesReadBelow([n], file).has(name) || declaredNames([n]).has(name),
	);
	return at !== -1 && gives(nodes[at]);
}

/**
 * Gives a `var` of Pug the place that it has in the code that Pug writes. The declarations
 * of a component come before its JSX, so that `p= T` above `- var T = 'v'` would show the
 * value, and a second `- var T` would change what is written above it: such a `var` is
 * written as an assignment, which runs where it stands. A `var` without a value keeps the
 * value that the template was given under the name, so at the top of a template it is left
 * out.
 * @param nodes
 * @param file
 * @param [scope] of a function of its own (a mixin, a loop, the block of a call): `given`,
 * its parameters, and `loop`, whether it keeps its variables for the next turn
 */
function orderDeclarations(nodes, file, scope) {
	const read = new Set();
	// Written without a declaration: a `var` after that would declare the name twice.
	const assigned = new Set();
	const declared = new Set(scope?.given);
	// The variables of a function that are read before their `var`: they are declared at
	// the start of it, where no prop of the same name is taken.
	const hoisted = new Set();
	const mixins = namesReadByMixins(nodes, file);
	const add = (names) => {
		for (const name of names) read.add(name);
	};
	const inner = (below, options) => orderDeclarations(below, file, options);
	const apart = declaredApart(nodes);
	const code = (n) => {
		let program;
		try {
			program = acorn.parse(n.val, { ecmaVersion: 'latest' });
		} catch {
			add(namesIn(n.val));
			return;
		}
		const out = [];
		let rewritten = false;
		for (const st of program.body) {
			const source = n.val.slice(st.start, st.end).replace(/;\s*$/, '');
			if (st.type !== 'VariableDeclaration' || st.kind !== 'var') {
				out.push(source);
				add(namesIn(source));
				if (st.expression?.type === 'AssignmentExpression') {
					const { left } = st.expression;
					if (left.type === 'Identifier') {
						assigned.add(left.name);
						read.delete(left.name);
					}
				}
				continue;
			}
			for (const d of st.declarations) {
				const declarator = n.val.slice(d.start, d.end);
				const names = bindingNames(d.id);
				const name = d.id.type === 'Identifier' ? d.id.name : undefined;
				if (d.init) add(namesIn(n.val.slice(d.init.start, d.init.end)));
				const branches = names.find((one) => apart.has(one));
				if (branches !== undefined) {
					// One variable for all of them, which each assigns to.
					const inLoop = scope?.loop && !settles(nodes, branches, file);
					if (name === undefined || DATA_VARS.has(name) || inLoop) {
						throw new Error(
							`${branches} is declared in more than one branch: declare it once above them`,
						);
					}
					rewritten = true;
					if (scope && !declared.has(name)) hoisted.add(name);
					if (d.init) {
						out.push(`${name} = ${n.val.slice(d.init.start, d.init.end)}`);
						assigned.add(name);
						read.delete(name);
					}
					continue;
				}
				if (!d.init && !scope && name !== undefined) {
					rewritten = true;
					continue;
				}
				const early =
					d.init &&
					names.some((one) => read.has(one) || assigned.has(one) || declared.has(one));
				if (early) {
					const known = names.every((one) => declared.has(one));
					const first = names.find((one) => !declared.has(one));
					if (!known && (scope?.loop || name === undefined || DATA_VARS.has(name))) {
						throw new Error(`${first} is declared after it is read: write it by hand`);
					}
					rewritten = true;
					if (scope && !known) hoisted.add(name);
					const value = n.val.slice(d.init.start, d.init.end);
					const target = n.val.slice(d.id.start, d.id.end);
					out.push(
						d.id.type === 'ObjectPattern'
							? `(${target} = ${value})`
							: `${target} = ${value}`,
					);
					for (const one of names) assigned.add(one);
				} else {
					out.push(`var ${declarator}`);
					for (const one of names) declared.add(one);
				}
				for (const one of names) read.delete(one);
			}
		}
		if (!rewritten) return;
		n.written = n.val;
		n.val = out.join(';\n');
		if (out.length === 0) n.unread = true;
	};
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Mixin' && !n.call) {
			const given = mixinParams(n.args).flatMap((p) => p.names ?? [p.name]);
			inner(n.block.nodes, { given });
			return;
		}
		if (n.type === 'Include') {
			const abs = includedFile(n, file);
			add(namesReadBelow(convertFile(abs).ast?.nodes ?? [], abs));
			return;
		}
		if (n.type === 'Each') {
			add(namesReadBelow([n], file));
			inner(n.block.nodes, { given: [n.val, n.key].filter(Boolean), loop: true });
			if (n.alternate) inner(n.alternate.nodes, {});
			return;
		}
		// `block vars` gives the defaults of what a page passes.
		if (n.type === 'NamedBlock' && n.nodes.every((c) => c.type === 'Code' && !c.buffer)) {
			return;
		}
		if (n.type === 'Code' && !n.buffer) {
			code(n);
		} else {
			for (const c of codeOf(n)) add(namesIn(c));
			if (n.type === 'Mixin') add(mixins);
		}
		// Pug writes the block of a call in a function of its own.
		if (n.type === 'Mixin') {
			if (!n.block) return;
			const own = declaredNames(n.block.nodes);
			add([...namesReadBelow(n.block.nodes, file)].filter((name) => !own.has(name)));
			inner(n.block.nodes, {});
			return;
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	if (hoisted.size > 0) {
		nodes.unshift({ ...codeNode(nodes[0], ''), declares: [...hoisted] });
	}
}

/**
 * The layouts that a file extends, the nearest first.
 * @param nodes the nodes of the file
 * @param file
 */
function layoutsOf(nodes, file) {
	const layouts = [];
	let from = file;
	let extended = nodes.find((n) => n.type === 'Extends');
	while (extended) {
		from = includedFile(extended, from);
		layouts.push(from);
		extended = convertFile(from).ast?.nodes.find((n) => n.type === 'Extends');
	}
	return layouts;
}

/**
 * Marks an assignment of a literal that nothing reads, of a name that the file does not
 * declare, to be left out: the component would hold a variable that it never reads, which
 * the types refuse.
 * @param nodes
 * @param file
 */
function markUnread(nodes, file) {
	const declared = new Set();
	const read = namesReadByMixins(nodes, file);
	// A mixin of a layout reads what a block of the page assigns.
	for (const layout of layoutsOf(nodes, file)) {
		namesReadByMixins(convertFile(layout).ast?.nodes ?? [], layout, { out: read });
	}
	const assignments = [];
	const add = (names) => {
		for (const name of names) read.add(name);
	};
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Mixin' && !n.call) return;
		if (n.type === 'Include') {
			const abs = includedFile(n, file);
			add(namesReadBelow(convertFile(abs).ast?.nodes ?? [], abs));
			return;
		}
		if (n.type === 'Code' && !n.buffer) {
			let program;
			try {
				program = acorn.parse(n.val, { ecmaVersion: 'latest' });
			} catch {
				add(namesIn(n.val));
				return walk(n.block);
			}
			for (const st of program.body) {
				const e = st.expression;
				const assigns =
					e?.type === 'AssignmentExpression' &&
					e.operator === '=' &&
					e.left.type === 'Identifier' &&
					isLiteral(e.right);
				if (assigns) {
					if (program.body.length === 1) {
						assignments.push({ node: n, name: e.left.name });
					}
					continue;
				}
				add(namesIn(n.val.slice(st.start, st.end)));
				for (const d of st.declarations ?? []) {
					for (const name of bindingNames(d.id)) declared.add(name);
				}
			}
		} else {
			for (const code of codeOf(n)) add(namesIn(code));
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(nodes);
	for (const { node, name } of assignments) {
		if (!read.has(name) && !declared.has(name)) node.unread = true;
	}
}

/**
 * A piece of code with names replaced, where it reads or declares them.
 * @param code
 * @param alias name -> the new name
 */
function renameCode(code, alias) {
	const options = { ecmaVersion: 'latest' };
	let ast;
	try {
		ast = acorn.parseExpressionAt(code, 0, options);
		if (code.slice(ast.end).trim() !== '') ast = acorn.parse(code, options);
	} catch {
		try {
			ast = acorn.parse(code, options);
		} catch {
			// Code that does not parse stops the conversion where it is converted.
			return code;
		}
	}
	const edits = [];
	renameReads(ast, alias, edits);
	let out = code;
	for (const e of edits.toSorted((a, b) => b.start - a.start)) {
		out = out.slice(0, e.start) + e.text + out.slice(e.end);
	}
	return out;
}

/**
 * Renames the parameters of a mixin that have a name which the code of a component uses
 * itself (`props`, `html()`), in its parameters and in its template: Pug runs it the same.
 * @param nodes
 * @param file
 */
function renameTakenNames(nodes, file) {
	const below = (n, alias) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) below(c, alias);
			return;
		}
		if (n.type === 'Include') {
			const abs = includedFile(n, file);
			const read = namesReadBelow(convertFile(abs).ast?.nodes ?? [], abs);
			for (const name of alias.keys()) {
				if (read.has(name)) {
					throw new Error(
						`an included file reads ${name}, a parameter of a mixin whose name the code of a component uses: rename it`,
					);
				}
			}
			return;
		}
		const code = (key, wrap) => {
			if (typeof n[key] === 'string') n[key] = wrap(n[key]);
		};
		const rename = (text) => renameCode(text, alias);
		if (n.type === 'Mixin') {
			if (n.call) code('args', (a) => rename(`[${a}]`).slice(1, -1));
		} else {
			code('test', rename);
			code('obj', rename);
			if (n.expr !== 'default') code('expr', rename);
			if (n.type === 'Code') code('val', rename);
			if (n.type === 'Each') {
				code('val', (v) => alias.get(v) ?? v);
				code('key', (v) => alias.get(v) ?? v);
			}
		}
		for (const a of n.attrs ?? []) {
			if (typeof a.val === 'string') a.val = rename(a.val);
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) below(n[key], alias);
	};
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
		if (n.type !== 'Mixin' || n.call || !n.args?.trim()) return;
		const head = `(${n.args}) => 0`;
		const taken = acorn
			.parseExpressionAt(head, 0, { ecmaVersion: 'latest' })
			.params.flatMap((p) => bindingNames(p.type === 'RestElement' ? p.argument : p))
			.filter((name) => name === 'html' || OWN_NAMES.test(name));
		if (taken.length === 0) return;
		const alias = new Map(taken.map((name) => [name, `_${name}`]));
		n.args = renameCode(head, alias).slice(1, -') => 0'.length);
		below(n.block, alias);
	};
	walk(nodes);
}

/**
 * Decides how each mixin of a file takes its parameters, once every mixin that it can call
 * is known. A call reads it from `params`, and the component from `paramsOf`.
 * @param own the mixins of the file
 * @param mixins the mixins a call of them may name
 */
function settleParams(own, mixins) {
	for (const mixin of own) {
		mixin.params = mixinParams(mixin.def.args, separatedParams(mixin, mixins));
		paramsOf.set(mixin.def, mixin.params);
	}
}

/**
 * Whether a call passes a name that is declared where it is written. In a mixin, what it
 * declares is seen in Pug only by a mixin that is defined inside of it: the others read the
 * template, whose values the props that are spread into the call hold already.
 * @param ctx
 * @param callee
 * @param name
 */
function passesName(ctx, callee, name) {
	const { within } = ctx;
	// What a mixin assigns without declaring is a variable of the template too.
	if (!within || within.template.has(name) || ctx.undeclared.has(name)) return true;
	// Every mixin of an included file, and what it calls, is inside of the mixin.
	if (within.included.has(callee.name)) return true;
	if (!callee.def.around?.includes(name)) return false;
	if (callee.params.some((p) => declaresParam(p, name))) return false;
	if (!templateReads(callee.def, callee.file, ctx.mixins)(name)) return true;
	if (readsName(callee.def.block?.nodes ?? [], name, callee.file, new Map())) {
		throw new Error(
			`${name} is a variable of a mixin, and a mixin that does not see it reads one of the same name (+${callee.def.name}, Pug reads the one of the template there): write it by hand`,
		);
	}
	return false;
}

/**
 * Whether a call passes a variable of a loop around it. Pug writes a loop in a function of
 * its own: a mixin that is not defined inside of it reads the variable outside.
 * @param ctx
 * @param callee
 * @param name
 */
function passesLoopName(ctx, callee, name) {
	if (ctx.within || !ctx.scope.flat().includes(name)) return true;
	if (callee.def.around?.includes(name) || callee.inLoop?.includes(name)) return true;
	// `assertNoHiddenReads` stops on a mixin defined inside a tag that reads it.
	if (
		callee.inner &&
		readsName(callee.def.block?.nodes ?? [], name, callee.file, new Map())
	) {
		return true;
	}
	if (
		ctx.overLoop.has(name) &&
		readsName(callee.def.block?.nodes ?? [], name, callee.file, ctx.mixins)
	) {
		throw new Error(
			`${name} is a variable of a loop around a call, and +${callee.def.name} reads the one outside of the loop, which cannot be passed: rename the variable of the loop`,
		);
	}
	return false;
}

/**
 * The mixins that a call after a file can name: those it can see through the contexts it
 * was written with. Its own come last, and win.
 * @param file
 * @param contexts
 */
function reachableMixins(file, contexts) {
	const out = new Map();
	for (const ctx of contexts) {
		for (const [name, m] of ctx.mixins) {
			if (out.get(name)?.file !== file) out.set(name, m);
		}
	}
	return out;
}

/**
 * Stops on what the converted code would drop, the block under a line of code (which Pug
 * puts in braces) or under an `include` (which fills the `yield` of the file), and on a
 * variable that has a name which the code of a component uses. A parameter with one is renamed
 * (`renameTakenNames`).
 * @param nodes
 */
function assertConvertible(nodes) {
	const named = (name) => {
		if (OWN_NAMES.test(name)) {
			throw new Error(
				`a variable takes a name that the code of a component uses: rename ${name}`,
			);
		}
	};
	const walk = (n, given = new Set()) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c, given);
			return;
		}
		if (n.type === 'Mixin' && !n.call) {
			const names = mixinParams(n.args).flatMap((p) => p.names ?? [p.name]);
			walk(n.block, new Set([...given, ...names]));
			return;
		}
		for (const code of codeOf(n)) {
			for (const name of namesIn(code, code)) if (!given.has(name)) named(name);
		}
		if (n.type === 'Code' && !n.buffer && n.block?.nodes.length > 0) {
			throw new Error(`a line of code has a block under it (${n.val}): write it by hand`);
		}
		if (n.type === 'Include' && n.block?.nodes.length > 0) {
			throw new Error('an include has a block under it: write it by hand');
		}
		if (n.type === 'Each') for (const name of [n.val, n.key]) if (name) named(name);
		if (n.type === 'Code' && !n.buffer) {
			let program;
			try {
				program = acorn.parse(mapExpr(n.val), { ecmaVersion: 'latest' });
			} catch {
				// Code that does not parse stops the conversion where it is converted.
				return;
			}
			for (const st of program.body) {
				for (const d of st.declarations ?? []) {
					for (const name of bindingNames(d.id)) named(name);
				}
			}
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key], given);
	};
	walk(nodes);
}

/**
 * Stops on a block of code of a layout, or `block vars`, that has more than declarations:
 * they give the defaults of what a page passes, and nothing else of them would run.
 * @param nodes its nodes, without the comments that Pug does not write
 */
function assertDeclarationsOnly(nodes) {
	const declares = (n) => {
		if (n.type !== 'Code' || n.buffer) return false;
		const { body } = acorn.parse(mapExpr(n.val), { ecmaVersion: 'latest' });
		return body.every(
			(st) =>
				st.type === 'VariableDeclaration' &&
				st.declarations.every((d) => d.id.type === 'Identifier'),
		);
	};
	if (!nodes.every(declares)) {
		throw new Error(
			'block vars (or a block of code of a layout) has code other than declarations of names: write it by hand',
		);
	}
}

/**
 * The names that the body of a mixin reads and that are not its parameters.
 * @param mixin
 * @param mixin.def
 * @param mixin.file
 */
function readByBody({ def, file }) {
	const own = new Set(mixinParams(def.args).flatMap((p) => p.names ?? [p.name]));
	const names = namesReadBelow(def.block?.nodes ?? [], file);
	return [...names].filter((name) => !own.has(name));
}

/**
 * The names that the nodes read before they write them, in the order of the template.
 * @param nodes
 * @param file the file the nodes are of
 * @param mixins the mixins a call may name, whose bodies are read where they are called
 */
function readFirst(nodes, file, mixins = new Map()) {
	const read = new Set();
	const written = new Set();
	const add = (names) => {
		for (const name of names) if (!written.has(name)) read.add(name);
	};
	for (const n of nodes) {
		if (n.type !== 'Code' || n.buffer) {
			add(namesReadBelow([n], file));
			for (const m of reachedMixins([n], file, mixins).values()) add(readByBody(m));
			continue;
		}
		const source = n.written ?? n.val;
		let program;
		try {
			program = acorn.parse(source, { ecmaVersion: 'latest' });
		} catch {
			// Code that does not parse stops the conversion where it is converted.
			continue;
		}
		for (const st of program.body) {
			const e = st.expression;
			const plain =
				e?.type === 'AssignmentExpression' &&
				e.operator === '=' &&
				e.left.type === 'Identifier';
			const part = plain ? e.right : st;
			add(namesIn(source.slice(part.start, part.end)));
			if (plain) written.add(e.left.name);
			for (const d of st.declarations ?? []) {
				for (const name of bindingNames(d.id)) written.add(name);
			}
		}
	}
	return read;
}

/**
 * The names outside of a mixin that it writes: those that it assigns to (`written`) and
 * those whose value it changes in place (`changed`).
 * @param def
 */
function writtenOutside(def) {
	const own = new Set(mixinParams(def.args).flatMap((p) => p.names ?? [p.name]));
	const written = new Set();
	const changed = new Set();
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Mixin' && !n.call) return;
		if (n.type === 'Code' && !n.buffer) {
			let program;
			try {
				program = acorn.parse(n.written ?? n.val, { ecmaVersion: 'latest' });
			} catch {
				return;
			}
			for (const name of hoistedNames(program)) own.add(name);
			for (const st of program.body) {
				for (const d of st.declarations ?? []) {
					for (const name of bindingNames(d.id)) own.add(name);
				}
			}
			assignedNames(program, written);
			mutatedNames(program, changed);
		} else {
			if (n.type === 'Each') for (const name of [n.val, n.key]) own.add(name);
			for (const code of codeOf(n)) {
				const tree = expressionTree(code);
				assignedNames(tree, written);
				mutatedNames(tree, changed);
			}
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(def.block);
	const outside = (names) => [...names].filter((name) => !own.has(name));
	return {
		written: outside(written),
		changed: outside(changed).filter((name) => !written.has(name)),
	};
}

/**
 * Stops on a mixin that the template calls and that writes a variable outside of it which
 * something reads again: Pug writes the variable of the template, while the component writes
 * one of its own. The template is the file with the layouts that it extends.
 * @param ast
 * @param file
 */
function assertNoTopWrites(ast, file) {
	const outside = ast.nodes.filter((n) => n.type !== 'Mixin' || n.call);
	const templates = [[outside, file]];
	const known = new Map();
	for (const layout of layoutsOf(ast.nodes, file)) {
		const info = convertFile(layout);
		templates.push([info.ast.nodes, layout]);
		for (const [name, m] of info.reachable ?? [])
			if (!known.has(name)) known.set(name, m);
	}
	for (const [name, m] of includedMixins(ast.nodes, file)) known.set(name, m);
	for (const def of ast.nodes) {
		if (def.type !== 'Mixin' || def.call) continue;
		known.set(component(def.name), { name: component(def.name), def, file });
	}
	const read = new Set();
	for (const [nodes, from] of templates) namesReadBelow(nodes, from, { out: read });
	const calledBesides = (def) => {
		const called = new Map(def && [[def]]);
		for (const [nodes, from] of templates) reachedMixins(nodes, from, known, called);
		called.delete(def);
		return called;
	};
	const readByCode = (def) => {
		const names = new Set();
		const walk = (n, from) => {
			if (!n || typeof n !== 'object') return;
			if (Array.isArray(n)) {
				for (const c of n) walk(c, from);
				return;
			}
			if (n.type === 'Mixin' && !n.call) return;
			if (n.type === 'Include') {
				const abs = includedFile(n, from);
				walk(convertFile(abs).ast?.nodes, abs);
				return;
			}
			if (n.type === 'Code' && !n.buffer) {
				for (const name of readFirst([n], from)) names.add(name);
			}
			for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key], from);
		};
		for (const [nodes, from] of templates) walk(nodes, from);
		for (const other of calledBesides(def).values()) walk(other.def.block, other.file);
		return names;
	};
	const calledInBlock = (def) => {
		const inBlock = (n, from) => {
			if (!n || typeof n !== 'object') return false;
			if (Array.isArray(n)) return n.some((c) => inBlock(c, from));
			if (n.type === 'Mixin' && !n.call) return false;
			if (n.type === 'Include') {
				const abs = includedFile(n, from);
				return inBlock(convertFile(abs).ast?.nodes, abs);
			}
			const content = n.type === 'NamedBlock' ? n.nodes : n.call && n.block?.nodes;
			if (content && reachedMixins(content, from, known).has(def)) return true;
			return ['block', 'consequent', 'alternate', 'nodes'].some((key) =>
				inBlock(n[key], from),
			);
		};
		return (
			templates.some(([nodes, from]) => inBlock(nodes, from)) ||
			[...calledBesides(def).values()].some((m) => inBlock(m.def.block, m.file))
		);
	};
	for (const mixin of calledBesides().values()) {
		const { def } = mixin;
		const { written, changed } = writtenOutside(def);
		if (written.length === 0 && changed.length === 0) continue;
		// A mixin that is called by something else reads what this one wrote: one that only it
		// calls is passed the variable.
		const byOthers = new Set([...calledBesides(def).values()].flatMap(readByBody));
		// The next call of it does too.
		const byNext = readFirst(def.block?.nodes ?? [], mixin.file, known);
		const constants = fileConstants.get(mixin.file);
		// A value that is changed in place is the same one everywhere, and the components run in
		// the order of the template. Not so for what is evaluated before: a line of code, and a
		// block, which is given to the component that writes it. A constant of the module is
		// the same one in the next page too.
		const isEarly = (name) =>
			constants?.has(name) ||
			readByCode(def).has(name) ||
			(calledInBlock(def) && (read.has(name) || byOthers.has(name)));
		for (const name of [...written, ...changed]) {
			const stops = written.includes(name)
				? read.has(name) || byOthers.has(name) || byNext.has(name)
				: isEarly(name);
			if (stops) {
				throw new Error(
					`the mixin ${def.name} changes ${name}, which is outside of it and is read again (Pug writes it there): write it by hand`,
				);
			}
		}
	}
}

/**
 * The tokens of a file without its `//-` comments, which Pug drops before it parses: one
 * between two lines of a text, or before an `else`, would part them.
 * @param tokens
 */
function withoutComments(tokens) {
	let inComment = false;
	let inBlock = false;
	return tokens.filter(({ type, buffer }) => {
		if (type === 'comment') {
			inComment = !buffer;
			return buffer;
		}
		if (!inComment) return true;
		if (type === 'start-pipeless-text') inBlock = true;
		if (type === 'end-pipeless-text') inComment = inBlock = false;
		else if (!inBlock && type !== 'start-pipeless-text' && type !== 'text') {
			inComment = false;
			return true;
		}
		return false;
	});
}

/**
 * Writes `#{'script'}` as the tag that it names: the content of an element that is read as text
 * is written in another way than that of the others.
 * @param nodes
 */
function nameTextTags(nodes) {
	for (const n of nodes) {
		const name =
			n.type === 'InterpolatedTag'
				? /^\s*(['"`])(\w+)\1\s*$/.exec(n.expr)?.[2]
				: undefined;
		if (TEXT_ELEMENTS.has(name)) Object.assign(n, { type: 'Tag', name });
		for (const key of ['block', 'consequent', 'alternate']) {
			const below = n[key];
			if (below) nameTextTags(below.type === 'Block' ? below.nodes : [below]);
		}
		if (n.nodes) nameTextTags(n.nodes);
	}
}

/**
 * Converts one file and keeps its TSX in `outputs`.
 * @param file
 * @param info receives what a file that includes or extends this one needs of it
 */
function convertSource(file, info) {
	const variantsOf = variantsAsked(file);
	const src = readFileSync(file, 'utf8');
	const tokens = withoutComments(lex(src, { filename: file }));
	const ast = parse(tokens, { filename: file, src });
	nameTextTags(ast.nodes);
	info.ast = ast;
	// The passes over the tree, in the order that each needs:
	// 1. `assertConvertible` reads the file as it was written.
	// 2. `renameTakenNames` renames parameters, which the passes below read by name.
	// 3. `carryIncluded` adds lines (`synthetic`) after the includes, from what the included
	//    files leave, which it reads as they wrote it (`written`).
	// 4. `orderDeclarations` writes a `var` as an assignment where Pug's order asks for it,
	//    those of the lines of 3 included.
	// 5. `markUnread` marks (`unread`) what nothing reads once 3 and 4 have written it.
	assertConvertible(ast.nodes);
	renameTakenNames(ast.nodes, file);
	const template =
		ast.nodes.some((n) => n.type === 'Extends') || writesMarkup(ast.nodes, file);
	info.unsettled = carryIncluded(ast.nodes, file, template);
	if (template) orderDeclarations(ast.nodes, file);
	else {
		for (const n of ast.nodes) {
			if (n.type !== 'Mixin' || n.call) continue;
			const given = mixinParams(n.args).flatMap((p) => p.names ?? [p.name]);
			orderDeclarations(n.block.nodes, file, { given });
		}
	}
	// A file of code alone becomes a component too.
	markUnread(ast.nodes, file);
	const outFile = outFileOf(file);
	if (path.relative(outRoot, outFile).startsWith('..')) {
		throw new Error(
			`${path.relative(srcRoot, file)} is converted to a file outside of the output: move it into the project`,
		);
	}
	const defs = ast.nodes.filter((n) => n.type === 'Mixin' && !n.call);
	const inner = innerMixins(ast.nodes);
	const extended = ast.nodes.find((n) => n.type === 'Extends');
	// The names that the module declares besides the mixins: a page that extends a layout is
	// named after the file, a file of mixins with markup of its own after it with `Body`.
	const markup = !extended && writesMarkup(ast.nodes, file);
	let taken = [];
	if (extended) taken = [pascal(file)];
	else if (defs.length > 0 && markup) taken = [`${pascal(file)}Body`];
	// Those of a page that extends a layout are checked where they are written.
	if (!extended) taken = taken.flatMap((n) => variantsOf(BODY).map((v) => n + v));
	assertOneOfEach([...defs, ...inner], inner, file, taken);
	moduleNames.set(file, {
		components: componentNames(file),
		mixins: new Set(
			// Those of the blocks of a page that extends a layout are all in `inner`.
			[...defs, ...inner].flatMap((d) => variantNames(component(d.name))),
		),
		imports: new Map(),
	});
	let text;
	if (extended) {
		text = convertChild(file, ast, extended, info);
	} else if (defs.length > 0) {
		// A file of mixins: one exported component per mixin.
		const contexts = [];
		const parts = [];
		const mixinParts = [];
		// A mixin of the file may call another one of it, whichever comes first.
		const sameFile = new Map();
		for (const def of [...defs, ...inner]) {
			sameFile.set(component(def.name), {
				name: component(def.name),
				params: mixinParams(def.args),
				file,
				inner: inner.includes(def),
				def,
			});
		}
		// What the file includes at its top level (other files of mixins) is seen by
		// every mixin of it.
		const top = newContext(file);
		for (const n of ast.nodes) if (n.type === 'Include') node(n, top, 0);
		settleParams(
			sameFile.values(),
			new Map([...includedMixins(ast.nodes, file), ...top.mixins, ...sameFile]),
		);
		// A name that a template changes is not a constant: the mixin takes its value from
		// each call. In a file of mixins alone, the template is the code around them.
		const { constants, constantCode } = moduleConstants(
			file,
			ast,
			contexts,
			changedNames(markup ? ast.nodes : ast.nodes.filter((n) => !defs.includes(n))),
		);
		const clash = [...constants].find((name) => sameFile.has(name));
		if (clash !== undefined) {
			throw new Error(
				`${clash} is a variable, and the component of a mixin of the file: rename one of them`,
			);
		}
		for (const def of [...defs, ...inner]) {
			const params = paramsOf.get(def);
			// What a file that includes this one sees: the mixins at the top.
			const isInner = inner.includes(def);
			if (!isInner) info.mixins.push({ name: component(def.name), params, file, def });
			const wanted = exportNeeds.get(file)?.has(component(def.name));
			const variants = variantsOf(component(def.name));
			assertVariantsFree(
				`the mixin ${def.name} is called`,
				component(def.name),
				variants,
				(name) => sameFile.has(name),
			);
			for (const variant of variants) {
				const componentName = component(def.name) + variant;
				const ctx = newContext(file);
				enterVariant(ctx, variant);
				ctx.unit = mixinUnit(file, component(def.name));
				for (const n of constants) ctx.declared.add(n);
				ctx.within = {
					template: new Set(constants),
					included: new Set(includedMixins(def.block.nodes, file).keys()),
				};
				for (const [k, v] of top.mixins) ctx.mixins.set(k, v);
				for (const [k, v] of top.named) ctx.named.set(k, v);
				for (const [k, v] of top.imports) ctx.imports.set(k, v);
				for (const [k, v] of sameFile) ctx.mixins.set(k, v);
				declareParams(params, ctx);
				// An inner mixin is the file's own; the one of the two that no call uses would be
				// an unused local, so both are exported then.
				const exported = isInner && variants.length === 1 && !wanted ? '' : 'export';
				let componentCode;
				try {
					const body = block(def.block.nodes, ctx, 1);
					if (isInner) assertNoOuterWrites(def, ctx);
					contexts.push(ctx);
					componentCode = componentText(
						ctx,
						componentName,
						body,
						exported,
						params,
					).trim();
				} catch (error) {
					if (exported !== '') throw error;
					mixinParts.push(failedPart(ctx, componentName, def, error));
					continue;
				}
				recordReads(ctx, componentCode, params);
				mixinParts.push({
					ctx,
					name: componentName,
					text: componentCode,
					droppable: exported === '',
					def: isInner ? def : undefined,
					reads: ctx.used,
				});
				for (const name of constants) {
					if (ctx.assigned.has(name)) {
						warnings.add(
							`${path.relative(srcRoot, file)}: the mixin ${def.name} assigns to ${name}, which the top of the file declares for all of them as a constant: write it by hand`,
						);
					}
				}
			}
		}
		// What the file writes besides its mixins is a component of its own (the
		// default export), which is what including the file shows.
		const bodyParts = [];
		if (markup) {
			for (const variant of variantsOf(BODY)) {
				const ctx = newContext(file);
				enterVariant(ctx, variant);
				for (const [k, v] of top.mixins) ctx.mixins.set(k, v);
				for (const [k, v] of top.named) ctx.named.set(k, v);
				for (const [k, v] of top.imports) ctx.imports.set(k, v);
				for (const [k, v] of sameFile) ctx.mixins.set(k, v);
				const body = block(
					ast.nodes.filter((n) => !(n.type === 'Mixin' && !n.call)),
					ctx,
					1,
				);
				contexts.push(ctx);
				const componentCode = componentText(
					ctx,
					`${pascal(file)}Body${variant}`,
					body,
					variant === '' ? 'export default' : 'export',
					[],
				);
				recordReads(ctx, componentCode);
				bodyParts.push(componentCode);
			}
			info.hasBody = true;
		}
		assertNoImportedTwin(inner, contexts);
		for (const p of mixinParts)
			if (p.def) assertNoHiddenReads(p.def, sameFile.get(component(p.def.name)), p.reads);
		const called = calledParts(mixinParts, bodyParts, contexts);
		assertPassable(file, ast, new Set(contexts.flatMap((c) => c.chainCalls)));
		assertSettled(file, ast.nodes, contexts, info.unsettled);
		info.reachable = reachableMixins(file, contexts);
		info.declares = declaresOf(ast, contexts);
		parts.push(...called, ...bodyParts);
		text = pruneUnusedImports(
			importLines(...contexts).join('\n') +
				'\n\n' +
				usedConstants(
					constantCode,
					parts.slice(0, parts.length - bodyParts.length).join('\n'),
				) +
				parts.join('\n\n') +
				'\n',
		);
	} else {
		const ctx = newContext(file);
		for (const def of inner) {
			ctx.mixins.set(component(def.name), {
				name: component(def.name),
				params: mixinParams(def.args),
				file,
				inner: true,
				def,
			});
		}
		settleParams(
			ctx.mixins.values(),
			new Map([...includedMixins(ast.nodes, file), ...ctx.mixins]),
		);
		const body = block(ast.nodes, ctx, 1);
		// A page that is a fragment has no `<html static>` to say it is written in
		// the order of the template: its meta says so.
		const fragmentPage =
			inPages(file) && !ast.nodes.some((n) => n.type === 'Tag' && n.name === 'html');
		const contexts = [ctx];
		// The constants are of the module when another module calls a mixin of the file.
		// Which they are is known before that: a page that calls one asks what it cannot pass.
		// A name that changes is not one: the mixin takes its value from each call.
		const exporting = exportNeeds.has(file);
		const top =
			inner.length > 0
				? moduleConstants(
						file,
						ast,
						exporting ? contexts : [],
						changedNames(ast.nodes),
						false,
					)
				: undefined;
		const constants = (exporting && top?.constants) || new Set();
		const constantCode = (exporting && top?.constantCode) || [];
		const mixinParts = mixinComponents(
			file,
			inner,
			ctx,
			variantsOf,
			contexts,
			new Set(inner),
			constants,
		);
		const pageParts = [componentText(ctx, pascal(file), body, 'export default', [])];
		recordReads(ctx, pageParts[0]);
		for (const variant of variantsOf(BODY).slice(1)) {
			const variantCtx = newContext(file);
			enterVariant(variantCtx, variant);
			variantCtx.mixins = ctx.mixins;
			const variantBody = block(ast.nodes, variantCtx, 1);
			contexts.push(variantCtx);
			pageParts.push(
				componentText(variantCtx, pascal(file) + variant, variantBody, 'export', []),
			);
		}
		assertNoImportedTwin(inner, contexts);
		for (const p of mixinParts)
			if (p.def)
				assertNoHiddenReads(p.def, ctx.mixins.get(component(p.def.name)), p.reads);
		const called = calledParts(mixinParts, pageParts, contexts);
		assertPassable(file, ast, new Set(contexts.flatMap((c) => c.chainCalls)));
		assertSettled(file, ast.nodes, contexts, info.unsettled);
		info.reachable = reachableMixins(file, contexts);
		info.declares = declaresOf(ast, contexts);
		const parts = [...called, ...pageParts];
		text = pruneUnusedImports(
			importLines(...contexts).join('\n') +
				'\n\n' +
				usedConstants(constantCode, called.join('\n')) +
				(fragmentPage ? 'export const meta = { kdStatic: true };\n\n' : '') +
				parts.join('\n\n') +
				'\n',
		);
	}
	assertOwnDefinitionLast(file, ast);
	assertNoTopWrites(ast, file);
	const named = declaredNames(ast.nodes);
	namesReadBelow(ast.nodes, file, { follow: false, out: named });
	namesReadByMixins(ast.nodes, file, { follow: false, out: named });
	if (named.has('html') && /^import .*\bhtml\b.* from 'kamado\/jsx';$/m.test(text)) {
		throw new Error(
			'a variable takes a name that the code of a component uses: rename html',
		);
	}
	const hidden = hiddenComponent(text);
	if (hidden !== undefined) {
		throw new Error(
			`the variable ${hidden} takes the name of a component that is rendered where it is seen: rename the variable`,
		);
	}
	outputs.set(outFile, mergeImports(text));
}

/**
 * Stops where Pug would call the mixin of an included file and the converted code calls the
 * one of the file: Pug defines a mixin when it runs the definition, and the last one wins.
 * @param file
 * @param ast
 */
function assertOwnDefinitionLast(file, ast) {
	const own = new Map(
		ast.nodes
			.filter((n) => n.type === 'Mixin' && !n.call)
			.map((n) => [component(n.name), n.name]),
	);
	if (own.size === 0) return;
	const defined = new Set();
	const included = new Set();
	const bodies = new Map(
		ast.nodes
			.filter((n) => n.type === 'Mixin' && !n.call)
			.map((n) => [component(n.name), n.block]),
	);
	const running = new Set();
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'Include') {
			if (running.size > 0) return;
			const info = converted.get(includedFile(n, file));
			const names = [
				...(info?.mixins ?? []).map((m) => m.name),
				...(info?.reachable?.keys() ?? []),
			];
			for (const name of names) {
				if (defined.has(name)) {
					throw new Error(
						`the mixin ${own.get(name)} is defined before an include that has one of the same name (Pug uses the included one): write it by hand`,
					);
				}
				if (own.has(name)) included.add(name);
			}
			return;
		}
		if (n.type === 'Mixin' && !n.call) {
			// The body runs when the mixin is called.
			defined.add(component(n.name));
			return;
		}
		if (n.type === 'Mixin') {
			const name = component(n.name);
			if (included.has(name) && !defined.has(name)) {
				throw new Error(
					`the mixin ${own.get(name)} is called before its definition and after an include that has one of the same name (Pug calls the included one): write it by hand`,
				);
			}
			if (bodies.has(name) && !running.has(name)) {
				running.add(name);
				walk(bodies.get(name));
				running.delete(name);
			}
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(ast.nodes);
}

/**
 * Stops on a layout that reads a name which a block of the page declares: Pug writes the
 * block in the layout, where what it declares is seen from then on, while the component
 * of the layout reads its props.
 * @param file the page
 * @param ast
 * @param parent the file of the layout
 * @param mixins the mixins a call of the layout may name
 */
function assertBlockDeclarationsUnread(file, ast, parent, mixins) {
	// What a block declares, and what the files that it includes declare.
	const declaredBy = (nodes) => {
		const names = declaredNames(nodes);
		const walk = (n) => {
			if (!n || typeof n !== 'object') return;
			if (Array.isArray(n)) {
				for (const c of n) walk(c);
				return;
			}
			if (n.type === 'Include') {
				const info = convertFile(includedFile(n, file));
				for (const name of info.declares ?? []) names.add(name);
				return;
			}
			if (n.type === 'Mixin' && !n.call) return;
			for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
		};
		walk(nodes);
		return names;
	};
	const ofPage = new Map(
		ast.nodes
			.filter((n) => n.type === 'NamedBlock' && n.name !== 'vars')
			.map((n) => [n.name, declaredBy(n.nodes)]),
	);
	if ([...ofPage.values()].every((names) => names.size === 0)) return;
	// The layout may extend another one: the template is the last of them, with the blocks
	// of those in between.
	const between = new Map();
	let layout = path.resolve(parent);
	for (;;) {
		const { nodes } = converted.get(layout).ast;
		const extended = nodes.find((n) => n.type === 'Extends');
		if (!extended) break;
		for (const n of nodes) {
			if (n.type === 'NamedBlock' && !between.has(n.name)) {
				between.set(n.name, { nodes: n.nodes, from: layout });
			}
		}
		layout = includedFile(extended, layout);
	}
	const declared = new Set();
	const hasBlock = (n) =>
		['block', 'consequent', 'alternate', 'nodes'].some((key) => {
			const child = n[key];
			if (Array.isArray(child))
				return child.some((c) => c.type === 'NamedBlock' || hasBlock(c));
			return Boolean(child) && hasBlock(child);
		});
	const check = (n, from) => {
		for (const name of declared) {
			if (readsName([n], name, from, mixins)) {
				throw new Error(
					`the layout reads ${name}, which a block of the page declares (Pug reads that value): declare it in the layout or in block vars: write it by hand`,
				);
			}
		}
	};
	const walk = (n, from) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c, from);
			return;
		}
		if (n.type === 'NamedBlock') {
			const names = ofPage.get(n.name);
			if (names) {
				for (const name of names) declared.add(name);
				return;
			}
			const override = between.get(n.name);
			walk(override?.nodes ?? n.nodes, override?.from ?? from);
			return;
		}
		if (n.type === 'Mixin' && !n.call) return;
		if (!hasBlock(n)) {
			check(n, from);
			return;
		}
		const keys = ['block', 'consequent', 'alternate', 'nodes'];
		check({ ...n, ...Object.fromEntries(keys.map((key) => [key, undefined])) }, from);
		for (const key of keys) walk(n[key], from);
	};
	walk(converted.get(layout).ast.nodes, layout);
}

/**
 * What a template declares, with what the files it includes declare.
 * @param ast
 * @param contexts
 */
function declaresOf(ast, contexts) {
	const names = declaredNames(ast.nodes);
	for (const ctx of contexts) for (const n of ctx.includedDecls) names.add(n);
	return names;
}

/**
 * Declares the parameters of a mixin in the context of its component. One that has the name
 * of a prop is passed on as the variable that it is.
 * @param params
 * @param ctx
 */
function declareParams(params, ctx) {
	for (const name of params.flatMap((p) => p.names ?? [p.name])) {
		ctx.declared.add(name);
		if (PROP_NAMES.has(name)) ctx.shadowed.add(name);
	}
}

/**
 * The components of the mixins that a page writes itself, exported only when another module
 * calls one (`exportNeeds`), or when a variant of it is written (`variantNeeds`). Each reads
 * the names of the page that a call passes, and calls the others through the mixins of the
 * page. Their contexts are added to `contexts` for the imports.
 * @param file
 * @param defs
 * @param page - The context of the page, whose mixins and imports they share
 * @param variantsOf what `variantsAsked` gives for the file
 * @param contexts
 * @param inner - Those of `defs` defined below the top
 * @param constants - The constants of the module, which the components do not declare
 * @returns `{ ctx, name, text, droppable }` for `calledParts`
 */
function mixinComponents(
	file,
	defs,
	page,
	variantsOf,
	contexts,
	inner = new Set(),
	constants = new Set(),
) {
	const parts = [];
	for (const def of defs) {
		const params = paramsOf.get(def);
		const variants = variantsOf(component(def.name));
		assertVariantsFree(
			`the mixin ${def.name} is called`,
			component(def.name),
			variants,
			(name) => defs.some((d) => component(d.name) === name),
		);
		const wanted = exportNeeds.get(file)?.has(component(def.name));
		for (const variant of variants) {
			const componentName = component(def.name) + variant;
			const mixCtx = newContext(file);
			enterVariant(mixCtx, variant);
			mixCtx.unit = mixinUnit(file, component(def.name));
			mixCtx.mixins = page.mixins;
			mixCtx.within = {
				template: new Set(constants),
				included: new Set(includedMixins(def.block.nodes, file).keys()),
			};
			for (const name of constants) mixCtx.declared.add(name);
			// A mixin of a file the page includes is imported by the page's module.
			for (const [spec, names] of page.named) mixCtx.named.set(spec, names);
			declareParams(params, mixCtx);
			// Of the two, the one that no call uses would be an unused local of the page.
			const exported = variants.length > 1 || wanted ? 'export' : '';
			let componentCode;
			try {
				const body = block(def.block.nodes, mixCtx, 1);
				if (inner.has(def)) assertNoOuterWrites(def, mixCtx);
				contexts.push(mixCtx);
				componentCode = componentText(
					mixCtx,
					componentName,
					body,
					exported,
					params,
				).trim();
			} catch (error) {
				if (exported !== '') throw error;
				parts.push(failedPart(mixCtx, componentName, def, error));
				continue;
			}
			recordReads(mixCtx, componentCode, params);
			parts.push({
				ctx: mixCtx,
				name: componentName,
				text: componentCode,
				droppable: exported === '',
				def: inner.has(def) ? def : undefined,
				reads: mixCtx.used,
			});
		}
	}
	return parts;
}

/**
 * A mixin of its own that could not be converted. Pug runs nothing of one that nothing
 * calls, and whether something does is known once the rest is written (`calledParts`).
 * @param ctx
 * @param name
 * @param def
 * @param error
 */
function failedPart(ctx, name, def, error) {
	return { ctx, name, text: '', droppable: true, error, def, reads: new Set() };
}

/**
 * The texts of the components of a module, without a mixin of its own that nothing calls
 * (Pug writes nothing for it; an unused local fails the type check). What such a mixin
 * would ask of the module (a helper of `each`, an export of another module, a check of the
 * variables of a layout) is taken off its context, and the exports of the others are
 * recorded.
 * @param parts - `{ ctx, name, text, droppable }`
 * @param others - The rest of the module
 * @param contexts - Every context of the module
 */
function calledParts(parts, others, contexts) {
	// A name in the text of the page (`p Card`) is not a call. Code the parser cannot
	// read counts by the text of its names, which only keeps what could go.
	const readsOf = new Map();
	const reads = (text, name) => {
		if (!readsOf.has(text)) readsOf.set(text, readNames(text));
		const r = readsOf.get(text);
		return r === undefined ? isIdentifierUsed(text, name) : r.has(name);
	};
	const out = new Set();
	for (let changed = true; changed;) {
		changed = false;
		for (const part of parts) {
			if (!part.droppable || out.has(part)) continue;
			const rest = [
				...others,
				...parts.filter((p) => p !== part && !out.has(p)).map((p) => p.text),
			];
			if (rest.some((text) => reads(text, part.name))) continue;
			out.add(part);
			changed = true;
		}
	}
	const failedOne = parts.find((p) => p.error && !out.has(p));
	if (failedOne) throw failedOne.error;
	for (const { ctx } of out) {
		Object.assign(ctx, {
			rt: new Set(),
			usesEach: false,
			usesEscape: false,
			usesClasses: false,
			usesStyle: false,
			usesRaw: false,
			usesJson: false,
			chainCalls: [],
			importedCalls: [],
			needs: [],
		});
	}
	const leftOut = new Set([...out].map(({ ctx }) => ctx));
	const kept = new Set(
		contexts.filter((ctx) => !leftOut.has(ctx)).flatMap((ctx) => ctx.refusals),
	);
	for (const { refusals } of leftOut) {
		for (const line of refusals) if (!kept.has(line)) refused.delete(line);
	}
	for (const ctx of contexts) {
		for (const [file, name] of ctx.needs) addTo(exportNeeds, file, name);
	}
	return parts.filter((p) => !out.has(p)).map((p) => p.text);
}

/**
 * Stops on a mixin defined below the top whose name a file it includes has too: the
 * module would import a name it also declares.
 * @param inner - The mixins defined below the top
 * @param contexts
 */
function assertNoImportedTwin(inner, contexts) {
	const imported = new Set();
	for (const ctx of contexts) {
		for (const name of ctx.imports.keys()) imported.add(name);
		for (const names of ctx.named.values()) for (const n of names) imported.add(n);
	}
	for (const def of inner) {
		if (imported.has(component(def.name))) {
			throw new Error(
				`the mixin ${def.name} is defined in the file, and a file it includes has one of the same name: write it by hand`,
			);
		}
	}
}

/**
 * A page that `extends` a layout: the layout component receives the code of the
 * `vars` block as props and every other block as an element in `slots`.
 * @param file
 * @param ast
 * @param extended
 * @param info receives what a file that extends this one needs of it
 */
function convertChild(file, ast, extended, info) {
	const ctx = newContext(file);
	const variantsOf = variantsAsked(file);
	// Pug adds `.pug` to a path without an extension.
	const named = path.extname(extended.file.path)
		? extended.file.path
		: `${extended.file.path}.pug`;
	const parent = named.startsWith('/')
		? path.join(libs, named)
		: path.resolve(path.dirname(file), named);
	const parentInfo = convertFile(parent);
	const spec = specOf(file, parent);
	const parentName = localName(ctx, spec, pascal(parent), true);
	ctx.imports.set(parentName, spec);
	renderUnit(ctx, path.resolve(parent));
	// Mixins written in the page are components of the same module: those at the top,
	// and those inside its blocks.
	const inner = innerMixins(ast.nodes);
	const defs = [...ast.nodes.filter((n) => n.type === 'Mixin' && !n.call), ...inner];
	for (const def of defs) {
		ctx.mixins.set(component(def.name), {
			name: component(def.name),
			params: mixinParams(def.args),
			file,
			inner: inner.includes(def),
			unexported: true,
			def,
		});
	}
	const included = mixinsFromOutside(file, ast, ctx, parentInfo);
	settleParams(
		defs.map((def) => ctx.mixins.get(component(def.name))),
		new Map([...includedMixins(ast.nodes, file), ...ctx.mixins]),
	);
	assertBlockDeclarationsUnread(file, ast, parent, parentInfo.reachable ?? new Map());
	const contexts = [ctx];
	const mixinParts = mixinComponents(
		file,
		defs,
		ctx,
		variantsOf,
		contexts,
		new Set(inner),
	);

	const blocks = ast.nodes.filter((n) => n.type === 'NamedBlock');
	for (const b of blocks) {
		if (b.mode && b.mode !== 'replace') {
			// The layout would have to show its own default and then the page's.
			throw new Error(
				`block ${b.mode} ${b.name} in ${file} is not converted: write it by hand`,
			);
		}
	}
	const fromLayout = layoutVariables(file, ast, parent);
	assertVariantsFree('the file is included', pascal(file), variantsOf(BODY), (name) =>
		defs.some((d) => component(d.name) === name),
	);
	// The slots of a variant are written as it writes, the layout around them stays as it is.
	const pages = variantsOf(BODY).map((variant) => {
		let pageCtx = ctx;
		if (variant !== '') {
			pageCtx = newContext(file);
			enterVariant(pageCtx, variant);
			pageCtx.imports.set(parentName, spec);
			pageCtx.mixins = ctx.mixins;
			contexts.push(pageCtx);
		}
		const exported = variant === '' ? 'export default' : 'export';
		for (const v of blocks.filter((n) => n.name === 'vars')) {
			assertDeclarationsOnly(v.nodes);
			children(v.nodes, pageCtx, 0);
		}
		const given = [...pageCtx.declared];
		// What the layout declares and the blocks read: after `given`, so that it is not
		// passed back to the layout.
		for (const entry of fromLayout) {
			pageCtx.declared.add(entry.names[0]);
			pageCtx.hoisted.push({ ...entry });
		}
		const slots = [];
		for (const n of blocks.filter((b) => b.name !== 'vars')) {
			const unit = pageCtx.unit;
			const content = `${unit}\0slot:${n.name}`;
			renderUnit(pageCtx, content);
			blockContents.push({ unit: content, name: n.name, of: path.resolve(parent) });
			pageCtx.unit = content;
			const { asText, pre } = slotPlace(parent, n.name);
			if (asText) pageCtx.asText++;
			if (pre) pageCtx.pre++;
			slots.push(
				`\t\t\t${JSON.stringify(n.name)}: (\n${block(n.nodes, pageCtx, 4)}\n\t\t\t)`,
			);
			if (asText) pageCtx.asText--;
			if (pre) pageCtx.pre--;
			pageCtx.unit = unit;
		}
		// A file that extends this one gives its blocks in `props.slots`: they win over
		// those of this file, and so do the values of its `vars`.
		const vars = given.length > 0 ? `{ ${given.join(', ')} }` : undefined;
		if (vars) slots.unshift(`\t\t\tvars: ${vars}`);
		slots.push('\t\t\t...(props as any).slots');
		const passed = vars ? ` {...${vars}} {...(props as any).slots?.vars}` : '';
		const body = `\t\t<${parentName} {...props}${passed} slots={{\n${slots.join(',\n')},\n\t\t}} />`;
		return componentText(pageCtx, pascal(file) + variant, body, exported, []);
	});
	assertNoImportedTwin(inner, contexts);
	for (const p of mixinParts)
		if (p.def) assertNoHiddenReads(p.def, ctx.mixins.get(component(p.def.name)), p.reads);
	const parts = calledParts(mixinParts, pages, contexts);
	assertPassable(file, ast, new Set(contexts.flatMap((c) => c.chainCalls)));
	assertSettled(file, ast.nodes, contexts, info.unsettled);
	info.reachable = reachableMixins(file, contexts);
	info.declares = declaresOf(ast, [...contexts, included]);
	for (const name of parentInfo.declares ?? []) info.declares.add(name);
	// A fragment of slots is evaluated before the layout's `<html static>` is
	// reached, so the page says it is static itself.
	const text = pruneUnusedImports(
		importLines(...contexts).join('\n') +
			'\n\n' +
			'export const meta = { kdStatic: true };\n\n' +
			parts.join('\n\n') +
			(parts.length > 0 ? '\n\n' : '') +
			pages.join('\n\n') +
			'\n',
	);
	return text;
}

/**
 * What the blocks of a page read of the variables that its layout declares, as
 * declarations of the page. Stops where the value is not known to the page, and where the
 * order of the blocks in the layout is not the one that the page writes them in.
 * @param file the page
 * @param ast
 * @param parent the layout that it extends
 * @returns declarations for the head of the component (`declarationEntry`)
 */
function layoutVariables(file, ast, parent) {
	const blocks = ast.nodes.filter((n) => n.type === 'NamedBlock' && n.name !== 'vars');
	const replaced = new Set(blocks.map((b) => b.name));
	const declaredByPage = declaredNames(ast.nodes);
	// The blocks and the parameters of the page bind names of their own.
	const bound = new Set();
	const bind = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) bind(c);
			return;
		}
		if (n.type === 'Each') for (const name of [n.val, n.key]) bound.add(name);
		if (n.type === 'Mixin' && !n.call) {
			for (const p of mixinParams(n.args)) {
				for (const name of p.names ?? [p.name]) bound.add(name);
			}
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) bind(n[key]);
	};
	bind(ast.nodes);
	const read = namesReadBelow(blocks, file);
	namesReadByMixins(ast.nodes, file, { out: read });

	// The template that Pug runs: the last layout of the chain, with the blocks of those in
	// between.
	const between = new Map();
	let root = path.resolve(parent);
	for (;;) {
		const { nodes } = convertFile(root).ast;
		const extended = nodes.find((n) => n.type === 'Extends');
		if (!extended) break;
		for (const n of nodes) {
			if (n.type === 'NamedBlock' && !between.has(n.name)) between.set(n.name, n);
		}
		root = includedFile(extended, root);
	}
	const order = [];
	// The variables that a block of the layout declares for what is around it.
	const ofBlocks = new Map();
	const outside = [];
	const walk = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) walk(c);
			return;
		}
		if (n.type === 'NamedBlock') {
			order.push(n.name);
			const block = between.get(n.name) ?? n;
			if (n.name !== 'vars') ofBlocks.set(n.name, declaredNames(block.nodes));
			walk(block.nodes);
			return;
		}
		for (const code of codeOf(n)) outside.push(code);
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
	};
	walk(convertFile(root).ast.nodes);
	const readByLayout = new Set(outside.flatMap((code) => [...namesIn(code)]));
	for (const [block, names] of ofBlocks) {
		if (!replaced.has(block)) continue;
		for (const name of names) {
			if ((readByLayout.has(name) || read.has(name)) && !declaredByPage.has(name)) {
				throw new Error(
					`${name} is declared by a default block (${block}) of the layout, which the page replaces: write it by hand`,
				);
			}
		}
	}

	// Pug runs the blocks in the order of the layout.
	const at = (name) => order.indexOf(name);
	for (const [w, writer] of blocks.entries()) {
		const names = declaredNames(writer.nodes);
		for (const [r, reader] of blocks.entries()) {
			if (w === r || (w < r && at(writer.name) < at(reader.name))) continue;
			const reads = readFirst(reader.nodes, file);
			const name = [...names].find((one) => reads.has(one));
			if (name !== undefined) {
				throw new Error(
					`the block ${reader.name} reads ${name}, which is written in another block (${writer.name}) that does not run before it in both orders: write it by hand`,
				);
			}
		}
	}

	const { values, declares } = leftBehind(parent, { replaced, layout: true });
	const fromVars = new Map();
	for (const layout of [
		path.resolve(parent),
		...layoutsOf(convertFile(parent).ast.nodes, parent),
	]) {
		for (const n of convertFile(layout).ast.nodes) {
			collectVars(n, fromVars);
		}
	}
	const mutated = new Set();
	const writes = (n) => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) {
			for (const c of n) writes(c);
			return;
		}
		if (n.type === 'Code' && !n.buffer) {
			try {
				mutatedNames(acorn.parse(mapExpr(n.val), { ecmaVersion: 'latest' }), mutated);
			} catch {
				// Code that does not parse stops the conversion where it is converted.
			}
		}
		for (const key of ['block', 'consequent', 'alternate', 'nodes']) writes(n[key]);
	};
	writes(ast.nodes);
	const entries = [];
	for (const name of declares) {
		if (!read.has(name) && !(mutated.has(name) && readByLayout.has(name))) continue;
		if (declaredByPage.has(name) || bound.has(name)) continue;
		const value = values.get(name);
		if (value === null || value === undefined || mutated.has(name)) {
			throw new Error(
				`${name} is declared by the layout and read or changed by the page, which its component cannot get: write it by hand`,
			);
		}
		entries.push({
			code: fromVars.has(name)
				? `const { ${name} = ${value} } = props as any;`
				: `const ${name} = ${value};`,
			names: [name],
			sideEffects: false,
		});
	}
	return entries;
}

/**
 * The names that the `block vars` of a layout declare.
 * @param n
 * @param out
 */
function collectVars(n, out) {
	if (!n || typeof n !== 'object') return;
	if (Array.isArray(n)) {
		for (const c of n) collectVars(c, out);
		return;
	}
	if (n.type === 'NamedBlock' && n.name === 'vars') {
		for (const name of declaredNames(n.nodes)) out.set(name, true);
		return;
	}
	for (const key of ['block', 'consequent', 'alternate', 'nodes'])
		collectVars(n[key], out);
}

/**
 * Writes the two imports of a module, of its default and of names, as one statement
 * (`import/no-duplicates` refuses two).
 * @param text the text of a module, with the imports that nothing uses left out
 */
function mergeImports(text) {
	const lines = text.split('\n');
	// Only the head of a module is imports and the empty lines between them: what is below
	// may hold the same text in a string.
	const end = lines.findIndex((line) => line !== '' && !line.startsWith('import '));
	const head = lines.slice(0, end);
	for (let i = 0; i < head.length; i++) {
		const sole = /^import ([\w$]+) from ('.*');$/.exec(head[i]);
		if (!sole) continue;
		const from = ` from ${sole[2]};`;
		const at = head.findIndex(
			(line) => line.startsWith('import {') && line.endsWith(from),
		);
		if (at === -1) continue;
		const names = head[at].slice('import '.length, -from.length);
		head[i] = `import ${sole[1]}, ${names}${from}`;
		head.splice(at, 1);
	}
	return [...head, ...lines.slice(end)].join('\n');
}

/**
 * Gives a page that extends a layout the mixins that are not its own: those of the files
 * it includes at its top level, and those of the layout (and of the layout of that).
 * @param file
 * @param ast
 * @param ctx the context of the page, which has its own mixins already
 * @param parentInfo
 * @returns The context its includes were read in
 */
function mixinsFromOutside(file, ast, ctx, parentInfo) {
	const own = new Map(ctx.mixins);
	const included = newContext(file);
	for (const n of ast.nodes) if (n.type === 'Include') node(n, included, 0);
	// Imported when they are called: the page may have a component of the same name as one
	// that it does not call.
	for (const [name, m] of included.mixins) {
		if (!own.has(name)) ctx.mixins.set(name, { ...m, lazy: true });
	}
	for (const [name, m] of parentInfo.reachable ?? []) {
		const mine = own.get(name) ?? included.mixins.get(name);
		if (mine && mine.file !== m.file) {
			throw new Error(
				`the mixin ${m.def.name} is defined in ${path.relative(srcRoot, mine.file)} and in ${path.relative(srcRoot, m.file)} (Pug uses the one of the layout): write it by hand`,
			);
		}
		// What the layout declares goes with it: a file that includes this one has no layout.
		ctx.mixins.set(name, {
			...m,
			lazy: true,
			chain: parentInfo.declares ?? new Set(),
			// One of a file that the layout includes is not of the layout itself.
			ofLayout: m.ofLayout !== false,
		});
	}
	return included;
}

/**
 * Stops on a call of a mixin of a layout, or of one that an included file does not export
 * by itself (inside of a tag, or at the top of a file that extends a layout), that reads
 * what the component cannot get: Pug reads the variables of the template, while
 * the component reads its props.
 * @param file the file of the calls
 * @param ast
 * @param calls the calls of such mixins, with the names of the loops around each
 */
function assertPassable(file, ast, calls) {
	if (calls.size === 0) return;
	// What the page passes to the layout, and what it declares anywhere.
	const given = declaredNames(
		ast.nodes.filter((n) => n.type === 'NamedBlock' && n.name === 'vars'),
	);
	const redeclared = declaredNames(ast.nodes);
	for (const { mixin, loops } of calls) {
		const of = `the mixin ${mixin.def.name} of ${path.relative(srcRoot, mixin.file)}`;
		const declares = mixin.chain || converted.get(mixin.file)?.declares;
		const why = mixin.chain
			? 'which the layout or a file that it includes declares and a page that extends it cannot pass'
			: 'which its file declares and a file that includes it cannot pass';
		const cannotPass = (name) =>
			new Error(`${of} reads ${name}, ${why}: write it by hand`);
		const rootUnit = mixinUnit(mixin.file, mixin.name);
		for (const name of mixin.def.around ?? []) {
			if (unitReads.get(rootUnit)?.reads.has(name)) throw cannotPass(name);
		}
		// What the mixin renders gets its props from it, so what those read counts too.
		for (const unit of closureOf(rootUnit, renders)) {
			const read = unitReads.get(unit);
			if (!read) continue;
			for (const name of read.reads) {
				const constant = fileConstants.get(read.file)?.has(name);
				if (loops.includes(name)) {
					throw new Error(
						`${of} reads ${name}, which a loop around the call declares too (Pug reads the one where the mixin is defined): write it by hand`,
					);
				}
				// The `block vars` of the page reach its own layout only.
				const passedOn = mixin.ofLayout && given.has(name);
				if (!constant && declares?.has(name) && !passedOn) {
					throw cannotPass(name);
				}
			}
			// A constant of a file of mixins whose value changes is not one to a caller.
			const changed = changedNames(converted.get(read.file)?.ast?.nodes ?? []);
			for (const name of fileConstants.get(read.file) ?? []) {
				if (changed.has(name) && isIdentifierUsed(read.text, name)) {
					throw cannotPass(name);
				}
				if (redeclared.has(name) && isIdentifierUsed(read.text, name)) {
					throw new Error(
						`${of} reads ${name}, which the page declares again (Pug reads the value of the page): write it by hand`,
					);
				}
			}
		}
	}
}

/**
 * Stops on a call of a mixin of another file that reads a variable which the template has
 * with another value than the component of the mixin: one that an included file leaves with
 * a value that is not known without running it, and a constant of its module that something
 * else writes after its file declared it.
 * @param file the file of the calls
 * @param nodes
 * @param contexts
 * @param unsettled what `carryIncluded` gives
 */
function assertSettled(file, nodes, contexts, unsettled) {
	const calls = new Set(contexts.flatMap((c) => c.importedCalls));
	if (calls.size === 0) return;
	const { writes } = leftBehind(file, { nodes });
	for (const mixin of calls) {
		for (const unit of closureOf(mixinUnit(mixin.file, mixin.name), renders)) {
			const read = unitReads.get(unit);
			if (!read) continue;
			const of = `the mixin ${mixin.def.name} of ${path.relative(srcRoot, mixin.file)}`;
			const constants = fileConstants.get(read.file) ?? new Set();
			for (const name of read.reads) {
				if (!unsettled?.has(name) || constants.has(name)) continue;
				throw new Error(
					`${of} reads ${name}, which an included file declares or changes and the component cannot get: write it by hand`,
				);
			}
			// What the constants read counts: one may be a function.
			const text =
				read.text + usedConstants(fileConstantCode.get(read.file) ?? [], read.text);
			for (const name of constants) {
				const all = writes.get(name) ?? [];
				const first = all.findIndex(({ from }) => from === read.file);
				if (first === -1 || !isIdentifierUsed(text, name)) continue;
				const other = all
					.slice(first + 1)
					.find(
						({ from, value }) =>
							from !== read.file && (value === null || value !== all[first].value),
					);
				if (other === undefined) continue;
				throw new Error(
					`${of} reads ${name}, which ${path.isAbsolute(other.from) ? path.relative(srcRoot, other.from) : other.from} changes after ${path.relative(srcRoot, read.file)} declares it (the component reads the constant of its file): write it by hand`,
				);
			}
		}
	}
}

/**
 * The names that a piece of Pug code reads.
 * @param code
 * @param mapped the code that is written for it
 */
function namesIn(code, mapped = mapExpr(code)) {
	try {
		return free(mapped, []);
	} catch {
		try {
			return freeStatement(acorn.parse(mapped, { ecmaVersion: 'latest' }), []);
		} catch {
			// Code that neither parses as: any identifier in it may be one.
			return new Set(mapped.match(/[A-Za-z_$][\w$]*/g));
		}
	}
}

/**
 * Whether a parameter of a mixin declares a name.
 * @param param
 * @param name
 */
function declaresParam(param, name) {
	return param.names?.includes(name) ?? param.name === name;
}

/**
 * Whether the template below the nodes reads a name, following what it includes and calls.
 * @param nodes
 * @param name
 * @param file the file the nodes are of
 * @param mixins the mixins a call may name
 * @param seen
 */
function readsName(nodes, name, file, mixins, seen = new Set()) {
	const inCode = (code) => typeof code === 'string' && namesIn(code).has(name);
	const walk = (n) => {
		if (!n || typeof n !== 'object') return false;
		if (Array.isArray(n)) {
			for (const c of n) {
				// From a declaration of its own on, the name is that one.
				const declares = c.type === 'Code' && !c.buffer && declaredNames([c]).has(name);
				if (declares && !inCode(c.val)) return false;
				if (walk(c)) return true;
			}
			return false;
		}
		if (n.type === 'Text' || n.type === 'Comment' || n.type === 'BlockComment') {
			return false;
		}
		if (n.type === 'Each' && (n.val === name || n.key === name)) {
			return inCode(n.obj) || walk(n.alternate);
		}
		if (n.type === 'Include') {
			const abs = includedFile(n, file);
			if (seen.has(abs)) return false;
			seen.add(abs);
			const info = converted.get(abs);
			const nodesOf = info?.ast?.nodes;
			if (nodesOf === undefined) return false;
			// The included file calls its own mixins, and those of the files it includes.
			const seenThere = new Map([...mixins, ...(info.reachable ?? [])]);
			return readsName(nodesOf, name, abs, seenThere, seen);
		}
		// A definition reads nothing: its body is looked at where it is called.
		if (n.type === 'Mixin' && !n.call) return false;
		if (n.type === 'Mixin' && n.call) {
			const called = mixins.get(component(n.name));
			if (called?.def && !seen.has(called.def)) {
				seen.add(called.def);
				const shadows = called.params.some((p) => declaresParam(p, name));
				if (
					!shadows &&
					readsName(called.def.block.nodes, name, called.file, mixins, seen)
				) {
					return true;
				}
			}
			return inCode(n.args) || walk(n.block);
		}
		if ([n.test, n.obj, n.expr, n.type === 'Code' ? n.val : undefined].some(inCode)) {
			return true;
		}
		if ((n.attrs ?? []).some((a) => inCode(a.val))) return true;
		return ['block', 'consequent', 'alternate', 'nodes'].some((key) => walk(n[key]));
	};
	return walk(nodes);
}

/**
 * Stops on a name that is out of reach where it is read.
 * @param name
 */
function outOfReach(name) {
	return new Error(
		`${name} is declared inside an if, a case or a tag and read outside of it (Pug keeps it): write it by hand`,
	);
}

/**
 * Stops when the code reads a name whose declaration is inside a function of the output
 * that it is not in.
 * @param names what the code reads
 * @param ctx
 */
function assertInReach(names, ctx) {
	if (ctx.lost.size === 0) return;
	for (const name of names) if (ctx.lost.has(name)) throw outOfReach(name);
}

/**
 * The same for what an included file or a mixin reads, which gets its names as props.
 * @param ctx
 * @param nodes the template of what is called
 * @param file
 * @param params those of a mixin, whose names are its own
 * @param mixins the mixins a call of the template may name
 */
function assertCalleeInReach(ctx, nodes, file, params = [], mixins = ctx.mixins) {
	for (const name of ctx.lost) {
		// A parameter of the mixin hides the name of the scope around it.
		if (params.some((p) => declaresParam(p, name))) continue;
		if (readsName(nodes, name, file, mixins)) throw outOfReach(name);
	}
}

/**
 * The end of a function of the output: what it declares is not seen after it. `var` is
 * seen there in Pug, and so is a `let` or a `const` of a tag, so reading either stops.
 * @param ctx
 * @param mark the number of declarations before the function
 */
function closeScope(ctx, mark) {
	for (const { name, kind, isNew } of ctx.scopeDecls.splice(mark)) {
		// A `let` or a `const` over an outer name shadows it, in Pug too.
		if (kind !== 'var' && !isNew) continue;
		ctx.lost.add(name);
		if (isNew) ctx.declared.delete(name);
	}
}

/**
 * The file that an `include` names.
 * @param n
 * @param from the file that includes
 */
function includedFile(n, from) {
	const p = path.extname(n.file.path) ? n.file.path : `${n.file.path}.pug`;
	return path.resolve(
		p.startsWith('/') ? path.join(libs, p) : path.resolve(path.dirname(from), p),
	);
}

const isBreak = (n) => n.type === 'Code' && !n.buffer && /^\s*break\s*;?\s*$/.test(n.val);
const branchOf = (n) => (n ? (n.type === 'Block' ? n.nodes : [n]) : []);
const breaksIn = (nodes) =>
	nodes.some(
		(n) =>
			isBreak(n) ||
			(n.type === 'Conditional' &&
				(breaksIn(n.consequent.nodes) || breaksIn(branchOf(n.alternate)))),
	);

/**
 * The nodes of a `when` up to where it breaks. What follows an `if` with a `- break` goes
 * into each of its branches, and each stops where it breaks.
 * @param nodes
 */
function withoutBreaks(nodes) {
	for (const [i, n] of nodes.entries()) {
		if (isBreak(n)) return nodes.slice(0, i);
		if (n.type !== 'Conditional' || !breaksIn([n])) continue;
		const rest = nodes.slice(i + 1);
		const consequent = withoutBreaks([...n.consequent.nodes, ...rest]);
		const alternate = withoutBreaks([...branchOf(n.alternate), ...rest]);
		if (consequent.length === 0 && alternate.length === 0) return nodes.slice(0, i);
		return [
			...nodes.slice(0, i),
			{
				...n,
				consequent: { type: 'Block', nodes: consequent },
				alternate: alternate.length > 0 ? { type: 'Block', nodes: alternate } : null,
			},
		];
	}
	return nodes;
}

/**
 * The value of a `when`. Pug writes `case 'a', 'b':`, which JavaScript reads as the last
 * value only: the others are left out, as the types refuse them, with a `warning:`.
 * @param n
 * @param ctx
 */
function whenValue(n, ctx) {
	const mapped = mapExpr(n.expr);
	let tree;
	try {
		tree = acorn.parseExpressionAt(mapped, 0, { ecmaVersion: 'latest' });
	} catch {
		return use(n.expr, ctx);
	}
	if (
		tree.type !== 'SequenceExpression' ||
		tree.expressions.slice(0, -1).some((e) => mayDoSomething(e))
	) {
		return use(n.expr, ctx);
	}
	warnings.add(
		`${path.relative(srcRoot, ctx.file)}: when ${n.expr} matches only the last value, as in Pug: write one \`when\` for each`,
	);
	const last = tree.expressions.at(-1);
	return use(mapped.slice(last.start, last.end), ctx);
}

/**
 *
 * @param n
 */
function indent(n) {
	return '\t'.repeat(n + 1);
}

/**
 *
 * @param expr
 * @param ctx
 */
function use(expr, ctx) {
	const mapped = mapExpr(expr);
	noteWrites(expressionTree(mapped), ctx);
	if (ctx.lost.size > 0) assertInReach(free(mapped, []), ctx);
	for (const n of free(mapped, [...ctx.declared])) ctx.used.add(n);
	// `p= n++` writes the variable, which cannot be a `const` then.
	const tree = expressionTree(mapped);
	const own = boundByFunctions(tree);
	for (const name of assignedNames(tree)) if (!own.has(name)) ctx.assigned.add(name);
	return typedExpression(mapped, acorn);
}

/**
 * An expression that Pug writes to the page. It writes the first value of `a, b`, which JSX
 * and a call read as something else.
 * @param code
 * @param ctx
 */
function written(code, ctx) {
	const mapped = mapExpr(code);
	let tree;
	try {
		tree = acorn.parseExpressionAt(mapped, 0, { ecmaVersion: 'latest' });
	} catch {
		return use(code, ctx);
	}
	if (tree.type === 'SequenceExpression' && tree.start === mapped.search(/\S/)) {
		throw new Error(`a comma expression is written (${code}): write it by hand`);
	}
	return use(code, ctx);
}

// The operators and the methods whose value is a boolean or a list, or may be one.
const COMPARISONS = new Set('== === != !== < <= > >= in instanceof'.split(' '));
const LIST_METHODS = new Set(
	'concat endsWith entries every filter flat flatMap has includes isArray keys map reverse slice some sort split startsWith test values'.split(
		' ',
	),
);

/**
 * Whether an expression gives, by how it is written, a boolean or a list: Pug writes `true`
 * and `1,2` for them, and JSX nothing and `12`. What a variable holds is not known.
 * @param node
 */
function showsOtherwise(node) {
	switch (node?.type) {
		case 'Literal': {
			return typeof node.value === 'boolean';
		}
		case 'ArrayExpression': {
			return true;
		}
		case 'UnaryExpression': {
			return node.operator === '!';
		}
		case 'BinaryExpression': {
			return COMPARISONS.has(node.operator);
		}
		case 'LogicalExpression': {
			return showsOtherwise(node.left) || showsOtherwise(node.right);
		}
		case 'ConditionalExpression': {
			return showsOtherwise(node.consequent) || showsOtherwise(node.alternate);
		}
		case 'CallExpression': {
			const { callee } = node;
			return (
				callee.name === 'Boolean' ||
				(callee.type === 'MemberExpression' &&
					!callee.computed &&
					LIST_METHODS.has(callee.property.name))
			);
		}
		default: {
			return false;
		}
	}
}

/**
 * Whether an expression that `showsOtherwise` finds may give no value, by how it is written.
 * @param node
 */
function mayBeNothing(node) {
	switch (node.type) {
		case 'ConditionalExpression': {
			return mayBeNothing(node.consequent) || mayBeNothing(node.alternate);
		}
		case 'LogicalExpression': {
			return (
				mayBeNothing(node.right) || (node.operator === '&&' && mayBeNothing(node.left))
			);
		}
		case 'Literal': {
			return node.value === null;
		}
		default: {
			return !showsOtherwise(node) && !isText(node);
		}
	}
}

/**
 * Children of a block as JSX lines (a fragment when there is not exactly one).
 * @param nodes
 * @param ctx
 * @param depth
 */
function block(nodes, ctx, depth) {
	const parts = children(nodes, ctx, depth);
	// One element stands for itself; text and expressions need a fragment.
	if (parts.length === 1 && parts[0].trimStart().startsWith('<')) return parts[0];
	return `${indent(depth)}<>\n${parts.join('\n')}\n${indent(depth)}</>`;
}

/**
 * The names that a piece of code may give another value when it runs.
 * @param tree
 * @param ctx
 */
function writtenBy(tree, ctx) {
	const own = boundByFunctions(tree);
	const names = [...assignedNames(tree), ...mutatedNames(tree), ...handedOn(tree)];
	const byCalls = mayDoSomething(tree) ? [...ctx.writtenByCalls] : [];
	return [...names.filter((name) => !own.has(name)), ...byCalls];
}

/**
 * Records what a piece of code may write.
 * @param tree
 * @param ctx
 * @param atHead whether it runs at the head of the component, where those after it follow it
 */
function noteWrites(tree, ctx, atHead = false) {
	if (!tree) return;
	for (const name of writtenByFunctions(tree)) ctx.writtenByCalls.add(name);
	if (atHead) return;
	for (const name of writtenBy(tree, ctx)) ctx.touched.add(name);
}

/**
 * Whether a declaration has to run where it is written, and not at the head of the
 * component: it reads what the code above it wrote, or it writes what is read above it.
 * @param code
 * @param ctx
 */
function staysInPlace(code, ctx) {
	const program = acorn.parse(mapExpr(code), { ecmaVersion: 'latest' });
	if ([...namesIn(code)].some((name) => ctx.touched.has(name))) return true;
	return ctx.started && mayDoSomething(program) && writtenBy(program, ctx).length > 0;
}

/**
 * The statements before some content without the declarations that nothing reads, which the
 * types refuse. One whose code may do something stays, with a `warning:`.
 * @param stmts `{ code }`, with the `names` and the `sideEffects` of a declaration
 * @param rest the content, in JSX
 * @param ctx
 */
function readStatements(stmts, rest, ctx) {
	let kept = stmts;
	const isRead = (stmt) => {
		const others = kept.filter((s) => s !== stmt).map((s) => s.code);
		const reads = readNames([...others, `(<>${rest}</>);`].join('\n'));
		return !reads || stmt.names.some((name) => reads.has(name));
	};
	for (let length = -1; length !== kept.length;) {
		length = kept.length;
		const unread = kept.find((s) => s.names && !s.sideEffects && !isRead(s));
		if (unread) kept = kept.filter((s) => s !== unread);
	}
	if (kept.length < stmts.length) ctx.leftOut = true;
	for (const s of kept) {
		if (s.names && s.sideEffects && !isRead(s)) warnUnread(s.names, ctx);
	}
	return kept;
}

/**
 * Warns of a declaration that nothing reads, which is written for what its code may do.
 * @param names
 * @param ctx
 */
function warnUnread(names, ctx) {
	warnings.add(
		`${path.relative(srcRoot, ctx.file)}: nothing reads ${names.join(', ')}, and its code may do something, so it is written: write it by hand`,
	);
}

/**
 * Children of a block as JSX lines, one string for a block whose content is text.
 * @param all the nodes, with those that are not written (`markUnread`)
 * @param ctx
 * @param depth
 */
function children(all, ctx, depth) {
	// What nothing reads is not written (`markUnread`).
	const nodes = all.filter((n) => !n.unread);
	if (ctx.asText > 0) {
		if (nodes.length === 0) return [];
		ctx.rt.add('html');
		return [`${indent(depth)}{html(${textOf(nodes, ctx)})}`];
	}
	const out = [];
	const inFunction = (code, rest) => {
		const inner = `${indent(depth + 2)}<>\n${rest.join('\n')}\n${indent(depth + 2)}</>`;
		return `${indent(depth)}{(() => {\n${code}\n${indent(depth + 1)}return (\n${inner}\n${indent(depth + 1)});\n${indent(depth)}})()}`;
	};
	for (let i = 0; i < nodes.length; i++) {
		const n = nodes[i];
		if (n.declares && ctx.nesting === 0) {
			for (const name of n.declares) {
				ctx.declared.add(name);
				ctx.hoisted.push(`let ${name}: any;`);
			}
			continue;
		}
		if (n.declares) {
			// Of a function of its own, which a variable of the same name outside is not in.
			const mark = ctx.scopeDecls.length;
			for (const name of n.declares) {
				ctx.scopeDecls.push({ name, kind: 'let', isNew: !ctx.declared.has(name) });
				ctx.declared.add(name);
				ctx.lost.delete(name);
			}
			const rest = children(nodes.slice(i + 1), ctx, depth + 2);
			closeScope(ctx, mark);
			const code = n.declares.map((name) => `${indent(depth + 1)}let ${name}: any;`);
			out.push(inFunction(code.join('\n'), rest));
			return out;
		}
		const declaration = n.type === 'Code' && !n.buffer && declaresOnly(n.val);
		if (declaration && ctx.nesting === 0 && !staysInPlace(n.val, ctx)) {
			// A declaration is visible to the rest of the template: it goes to the
			// top. An assignment stays where it is, so that what comes before it
			// sees the old value (`- x = true` ... `- x = false` ...).
			ctx.hoisted.push(declarationEntry(n.val, useStmt(n.val, ctx, true)));
			continue;
		}
		if (n.type === 'Code' && !n.buffer) {
			// Statements: the rest of the siblings go into a function that sees them.
			let stmts = [];
			let j = i;
			while (j < nodes.length && nodes[j].type === 'Code' && !nodes[j].buffer) {
				stmts.push(nodes[j].val);
				j++;
			}
			// What they declare is known to the rest once they were read.
			const mark = ctx.scopeDecls.length;
			stmts = stmts.map((s) => {
				const code = useStmt(s, ctx);
				// Of those in a branch, the ones that nothing reads are written.
				const mayGo = ctx.nesting === 0 && declaresOnly(s);
				return mayGo ? declarationEntry(s, code) : { code };
			});
			ctx.started = true;
			// They are of the function that is written here: a declaration at the head of the
			// component does not see them.
			for (const { name } of ctx.scopeDecls.slice(mark)) ctx.touched.add(name);
			const rest = children(nodes.slice(j), ctx, depth + 2);
			closeScope(ctx, mark);
			const kept = readStatements(stmts, rest.join('\n'), ctx);
			if (kept.length === 0) out.push(...rest);
			else {
				const code = kept.map((s) => `${indent(depth + 1)}${s.code}`);
				out.push(inFunction(code.join('\n'), rest));
			}
			return out;
		}
		if (n.type === 'Text') {
			const breaks = (k) => k?.type === 'Text' && k.val.includes('\n');
			n.afterBreak = breaks(nodes[i - 1]);
			n.beforeBreak = breaks(nodes[i + 1]);
		}
		const lines = node(n, ctx, depth);
		if (lines.length > 0) {
			ctx.started = true;
			out.push(lines.join('\n'));
		}
	}
	return out;
}

/**
 * The names that a pattern binds.
 * @param pattern
 */
function bindingNames(pattern) {
	switch (pattern.type) {
		case 'Identifier': {
			return [pattern.name];
		}
		case 'ObjectPattern': {
			return pattern.properties.flatMap((p) =>
				bindingNames(p.type === 'RestElement' ? p.argument : p.value),
			);
		}
		case 'ArrayPattern': {
			return pattern.elements.filter(Boolean).flatMap((p) => bindingNames(p));
		}
		case 'AssignmentPattern': {
			return bindingNames(pattern.left);
		}
		case 'RestElement': {
			return bindingNames(pattern.argument);
		}
		default: {
			return [];
		}
	}
}

// file -> the names that its code assigns to, and those whose value it changes
const changesOf = new Map();
/**
 * The names that a program declares with an object or a list, and that the file gives another
 * value (`o = null`) or an element of another type (`list.push(1)`).
 * @param program
 * @param file
 */
function looseNames(program, file) {
	if (!changesOf.has(file)) {
		const assigned = new Set();
		const walk = (n) => {
			if (!n || typeof n !== 'object') return;
			if (Array.isArray(n)) {
				for (const c of n) walk(c);
				return;
			}
			if (n.type === 'Code') {
				try {
					assignedNames(acorn.parse(n.val, { ecmaVersion: 'latest' }), assigned);
				} catch {
					// Code that does not parse stops the conversion where it is converted.
				}
			}
			for (const key of ['block', 'consequent', 'alternate', 'nodes']) walk(n[key]);
		};
		const nodes = converted.get(file)?.ast?.nodes ?? [];
		walk(nodes);
		changesOf.set(file, { assigned, changed: changedNames(nodes) });
	}
	const { assigned, changed } = changesOf.get(file);
	const loose = new Set();
	for (const { type, declarations } of program.body) {
		if (type !== 'VariableDeclaration') continue;
		for (const { id, init } of declarations) {
			if (init?.type === 'ObjectExpression' && assigned.has(id.name)) loose.add(id.name);
			const isList = init?.type === 'ArrayExpression' && init.elements.length > 0;
			if (isList && changed.has(id.name)) loose.add(id.name);
		}
	}
	return loose;
}

/**
 *
 * @param stmt
 * @param ctx
 * @param atHead whether it goes to the head of the component
 */
function useStmt(stmt, ctx, atHead = false) {
	if (/^\s*break\s*;?\s*$/.test(stmt)) {
		throw new Error(
			'- break is converted only as a statement of a when, or of an if in it: write it by hand',
		);
	}
	const mapped = mapExpr(stmt);
	let program;
	try {
		program = acorn.parse(mapped, { ecmaVersion: 'latest' });
	} catch (error) {
		throw new Error(`cannot parse statement: ${mapped}: ${error.message}`);
	}
	// The initialisers (and expression statements) are what reads variables; a
	// name declared earlier is not a free one. What this declares is registered
	// here, after its own initialiser was read.
	const local = [...ctx.declared];
	const declare = [];
	const read = (node, own = []) => {
		if (ctx.lost.size > 0) {
			assertInReach(free(mapped.slice(node.start, node.end), []), ctx);
		}
		for (const n of free(mapped.slice(node.start, node.end), local)) {
			// `var title = title || "x"` would take the value a page passes, which a
			// local of the same name hides.
			if (own.includes(n)) {
				throw new Error(
					`${n} is read in the code that declares it (${mapped.slice(0, 80)}): write it by hand`,
				);
			}
			ctx.used.add(n);
		}
	};
	noteWrites(program, ctx, atHead);
	for (const node of program.body) {
		if (node.type === 'VariableDeclaration') {
			for (const d of node.declarations) {
				const names = bindingNames(d.id);
				if (d.init) read(d.init, names);
				for (const n of names) {
					local.push(n);
					ctx.scopeDecls.push({
						name: n,
						kind: node.kind,
						isNew: !ctx.declared.has(n),
					});
					ctx.declared.add(n);
					ctx.lost.delete(n);
				}
			}
		} else if (node.type === 'ExpressionStatement') {
			const e = node.expression;
			if (
				e.type === 'AssignmentExpression' &&
				e.left.type === 'Identifier' &&
				!local.includes(e.left.name)
			) {
				// Pug code may assign a variable it never declared: it becomes a local.
				// `q += x` reads `q`.
				if (e.operator !== '=') assertInReach([e.left.name], ctx);
				ctx.lost.delete(e.left.name);
				read(e.right, [e.left.name]);
				declare.push(e.left.name);
				ctx.undeclared.add(e.left.name);
				local.push(e.left.name);
				ctx.declared.add(e.left.name);
			} else {
				read(e);
				// `options = options || {}` of a mixin argument: it cannot be a `const`.
				for (const n of assignedNames(e)) ctx.assigned.add(n);
			}
		} else {
			// An `if`, a loop, a function: what it reads and does not declare is free.
			if (node.type === 'FunctionDeclaration' && node.id) {
				local.push(node.id.name);
				ctx.scopeDecls.push({
					name: node.id.name,
					kind: 'var',
					isNew: !ctx.declared.has(node.id.name),
				});
				ctx.declared.add(node.id.name);
				ctx.lost.delete(node.id.name);
			}
			if (ctx.lost.size > 0) assertInReach(freeStatement(node, []), ctx);
			for (const n of freeStatement(node, local)) ctx.used.add(n);
			for (const n of assignedNames(node)) ctx.assigned.add(n);
		}
	}
	// A variable Pug code assigns is visible to the rest of the template, wherever the
	// assignment is: its `let` goes to the top of the component.
	for (const n of declare) {
		// A prop that the code assigns is a local that starts as the prop, and what
		// an included file or a mixin gets (it would read the prop otherwise).
		if (PROP_NAMES.has(n)) ctx.shadowed.add(n);
		// Pug reads what the page passes until the assignment runs, which shows where the
		// name is read before it, or where it may not run.
		const passed = ctx.used.has(n) || ctx.nesting > 0;
		let start = '';
		if (PROP_NAMES.has(n)) start = ` = (props as any).${n}`;
		else if (passed) start = ` = (props as any).${n} ?? (props as any).meta?.${n}`;
		// A declaration above may read what the page passes.
		const reader = ctx.hoisted.findIndex((h) =>
			isIdentifierUsed(typeof h === 'string' ? h : h.code, n),
		);
		ctx.hoisted.splice(
			reader === -1 ? ctx.hoisted.length : reader,
			0,
			`let ${n}: any${start};`,
		);
	}
	const typedCode = typedProgram(mapped, program, looseNames(program, ctx.file));
	return typedCode.endsWith(';') || typedCode.endsWith('}') ? typedCode : `${typedCode};`;
}

/**
 * Whether the value of an expression is a text, whatever the variables in it hold.
 * @param node
 */
function isText(node) {
	if (node?.type === 'Literal') return typeof node.value === 'string';
	if (node?.type === 'TemplateLiteral') return true;
	if (node?.type === 'ConditionalExpression') {
		return isText(node.consequent) && isText(node.alternate);
	}
	return (
		node?.type === 'BinaryExpression' &&
		node.operator === '+' &&
		(isText(node.left) || isText(node.right))
	);
}

// What a string between quotes of JSX would not keep as it is.
const NOT_PLAIN = /["&<>{}\\\t-\r]/;
// A value that has no entity in it: a number, a boolean, nothing.
const BARE_VALUE = /^(?:-?[\d.]+|true|false|null|undefined)$/;

/**
 * The value of an attribute that is empty for `true`, and left out for `false`.
 * @param code
 */
function asAttribute(code) {
	return `((v: any) => (v === true ? "" : v === false ? undefined : v))(${code})`;
}

/**
 * Whether the value of an expression may be an object, by how it is written.
 * @param node
 */
function mayBeObject(node) {
	switch (node?.type) {
		case 'ConditionalExpression': {
			return mayBeObject(node.consequent) || mayBeObject(node.alternate);
		}
		case 'LogicalExpression': {
			return mayBeObject(node.left) || mayBeObject(node.right);
		}
		case 'Identifier': {
			return node.name !== 'undefined';
		}
		case 'ObjectExpression':
		case 'ArrayExpression': {
			return true;
		}
		case 'CallExpression': {
			const { object, property } = node.callee;
			return object?.name !== 'JSON' || property.name !== 'stringify';
		}
		case 'MemberExpression': {
			return node.computed || node.property.name !== 'length';
		}
		default: {
			return false;
		}
	}
}

/**
 * What a browser reads for the text that Pug writes in an attribute without escaping it.
 * @param text
 */
function readEntities(text) {
	try {
		return _raw(text);
	} catch (error) {
		throw new Error(`${error.message}: write the character, and \`&amp;\` for an \`&\``, {
			cause: error,
		});
	}
}

/**
 *
 * @param tag
 * @param ctx
 */
function attrsOf(tag, ctx) {
	const classes = [];
	const out = [];
	const spread = [];
	let id;
	if ((tag.attributeBlocks ?? []).length > 0) {
		// `&attributes(obj)` would be left out without a word.
		throw new Error(
			`&attributes of <${tag.name}> in ${ctx.file} is not converted: write it by hand`,
		);
	}
	for (const a of tag.attrs) {
		const name = a.name;
		const val = a.val;
		const isString = typeof val === 'string' && isStringLiteral(val);
		// Pug writes the value of `href!=` as it is: what a browser reads is its text with the
		// entities read, which the runtime escapes again.
		let strValue = isString ? expressionTree(val).value : undefined;
		if (isString && !a.mustEscape) strValue = readEntities(strValue);
		const read = (code = val) => {
			const written = use(code, ctx);
			if (a.mustEscape || val === true || BARE_VALUE.test(val)) return written;
			ctx.usesRaw = true;
			return `_raw(${written})`;
		};
		if (name === 'class') {
			// Pug writes no `class` for an empty name.
			if (strValue === '') continue;
			if (isString) classes.push(strValue);
			else classes.push({ expr: read() });
			continue;
		}
		if (!JSX_ATTRIBUTE_NAME.test(name)) {
			// A name JSX cannot write: spread an object. The runtime drops the ones that are
			// not an XML Name, so the page loses the attribute without a word at the build.
			if (!isWritableName(name)) {
				warnings.add(
					`${path.relative(srcRoot, ctx.file)}: the attribute ${JSON.stringify(name)} of <${tag.name}> is not written by the runtime (as React does not): write the element with html() or html.inject`,
				);
			}
			spread.push(
				`${JSON.stringify(name)}: ${isString ? JSON.stringify(strValue) : val === true ? '""' : read()}`,
			);
			continue;
		}
		if (/^on[a-z]+$/i.test(name)) {
			// An event handler takes a function in the types, and the string Pug wrote is
			// output only by a static page: spread it, as written, so that it is not typed.
			// It stays where it was written: the order of the attributes is the output's.
			out.push(
				`{...({ ${JSON.stringify(name)}: ${isString ? JSON.stringify(strValue) : val === true ? '""' : read()} } as any)}`,
			);
			continue;
		}
		if (name === 'style' && val !== true) {
			// CSS text (a string, a template literal, a variable): a static page
			// (`<html static>`) writes a string as it is, as Pug did.
			// The type of `style` is an object: the CSS text goes in as it is.
			let text = isString ? JSON.stringify(strValue) : read();
			if (!isString && !isText(expressionTree(mapExpr(val)))) {
				ctx.usesStyle = true;
				text = `_style(${text})`;
			}
			out.push(`style={(${text}) as any}`);
			continue;
		}
		const prop = propOf.get(name.toLowerCase()) ?? name;
		const kind = kindOf.get(prop);
		const type =
			isString || val === true ? undefined : expressionTree(mapExpr(val))?.type;
		if (type === 'ObjectExpression' || type === 'ArrayExpression') {
			out.push(`${prop}={JSON.stringify(${use(val, ctx)})}`);
			if (name === 'id') id = true;
			continue;
		}
		// `selected` of an option and `checked` of an input are not in the table (React writes
		// them in the code of the element). `disabled="disabled"` of Pug is the attribute
		// `disabled`, and the types of these props take a boolean, not a string (the kind
		// OVERLOADED_BOOLEAN, `download`, takes a string: it stays as written).
		const element = elementBooleans.has(`${tag.name}:${prop}`);
		if (val === true || ((element || kind === 1) && isString && strValue === name)) {
			// BOOLEAN kinds are bare; others are empty strings. An empty string is not selected
			// or checked.
			out.push(kind === 1 || kind === 2 || element ? prop : `${prop}=""`);
		} else if (
			isString &&
			NUMBER_PROPS.has(prop) &&
			/^-?(?:0|[1-9]\d*)$/.test(strValue)
		) {
			// `maxlength="255"` of Pug: the types of these props are `number`.
			out.push(`${prop}={${strValue}}`);
		} else if (isString && prop === 'hidden' && strValue === 'until-found') {
			// The type of `hidden` of @types/react has no `until-found` (it is a value of HTML).
			out.push(`${prop}={${JSON.stringify(strValue)} as any}`);
		} else if (isString) {
			out.push(
				NOT_PLAIN.test(strValue)
					? `${prop}={${JSON.stringify(strValue)}}`
					: `${prop}="${strValue}"`,
			);
		} else if (/^(?:data|aria)-/i.test(name) || ENUMERATED_BOOLEAN_PROPS.has(prop)) {
			// A value of true is an empty attribute in Pug (an HTML5 page, as the bare
			// attribute above), and false leaves it out; React writes "true" and "false" for
			// `data-*`, `aria-*` and the props whose values are those words (`draggable`).
			const v = read();
			if (/^data-/i.test(name) && mayBeObject(expressionTree(mapExpr(val)))) {
				ctx.usesJson = true;
				out.push(`${prop}={_json(${v})}`);
				continue;
			}
			out.push(`${prop}={${asAttribute(v)}}`);
		} else {
			// Pug leaves out an attribute whose value is `false` or `null`, as it does for
			// `undefined`: such a branch of a condition is `undefined`, which the types of a
			// text prop take. A boolean prop and a boolean-ish one (`value`) mean something
			// with `false`, which stays; their `null` is not written by React either.
			const value = omittedBranchesToUndefined(val, acorn, {
				keepFalse: kind === 1 || kind === 2 || kind === 5,
			});
			// `title=a == b`: React leaves out the true of a text prop, whose type takes no
			// number either. A boolean prop and one that holds a number take the value.
			const isText = !element && !NUMBER_PROPS.has(prop) && ![1, 2, 3, 4].includes(kind);
			const known = isText && isNumberOrBoolean(expressionTree(mapExpr(value)));
			out.push(`${prop}={${known ? asAttribute(read(value)) : read(value)}}`);
		}
		if (name === 'id') id = true;
	}
	if (classes.length > 0) {
		if (classes.every((c) => typeof c === 'string')) {
			const joined = classes.join(' ');
			out.unshift(
				NOT_PLAIN.test(joined)
					? `className={${JSON.stringify(joined)}}`
					: `className="${joined}"`,
			);
		} else {
			// A value may be a list of names, or an object whose keys are names.
			ctx.usesClasses = true;
			const values = classes.map((c) =>
				typeof c === 'string' ? JSON.stringify(c) : c.expr,
			);
			const none = classes.every((c) => typeof c !== 'string') ? ' || undefined' : '';
			out.unshift(`className={_classes([${values.join(', ')}])${none}}`);
		}
	}
	// Cast, so that an element whose only attribute is one of these is not an error of the
	// types ("no properties in common").
	if (spread.length > 0) out.push(`{...({ ${spread.join(', ')} } as any)}`);
	return out;
}

// What an element may hold that is a component of its own, or that a component is given.
const COMPONENT_NODES = new Set(['Include', 'Mixin', 'MixinBlock', 'NamedBlock']);

/**
 * An element whose content is text (`TEXT_ELEMENTS`). Its content is given as one string: the
 * runtime writes nothing for a list of children of a `title` or a `style`, or for an element
 * in a `script`, takes one child of a `textarea`, and escapes what a `script` holds as it is.
 * @param n the element
 * @param open its start tag, without the brackets
 * @param kids its nodes
 * @param ctx
 * @returns the JSX of the element, or `undefined` when the children that `node` writes are
 * right as they are
 */
function textElement(n, open, kids, ctx) {
	const name = n.name.toLowerCase();
	const close = `</${n.name}>`;
	const sole = kids.length === 1 ? kids[0] : undefined;
	const soleValue = sole?.type === 'Code' && sole.buffer && !sole.block;
	const escapes = name === 'title' || name === 'textarea';
	// What a `title` or a `textarea` holds is read with its entities: one text or value is
	// written as in any element.
	if (escapes && (sole?.type === 'Text' || (soleValue && sole.mustEscape))) return;
	const inner = (value) => {
		if (name !== 'textarea') {
			return `<${open} dangerouslySetInnerHTML={{ __html: ${value} }} />`;
		}
		// React takes no raw HTML for a `textarea`, but a text that is escaped already.
		ctx.rt.add('html');
		return `<${open}>{html(${value})}${close}`;
	};
	// The line breaks of a `.` block are nodes of their own: pug-code-gen writes the values
	// of the text nodes one after another, as they are, so a `\n` between them would make
	// three of each.
	if (kids.every((k) => k.type === 'Text')) return inner(JSON.stringify(blockText(kids)));
	if (soleValue && !sole.mustEscape) {
		const value = written(sole.val, ctx);
		return inner(name === 'textarea' ? `'' + ((${value}) ?? '')` : value);
	}
	ctx.text++;
	ctx.asText++;
	const value = textOf(kids, ctx);
	ctx.asText--;
	ctx.text--;
	return inner(value);
}

/**
 * The content of an element whose content is text, as the expression of one string.
 * @param nodes
 * @param ctx
 */
function textOf(nodes, ctx) {
	const parts = textParts(nodes, ctx);
	if (parts === undefined) {
		throw new Error(
			`an element whose content is text (${[...TEXT_ELEMENTS].join(', ')}) has something else in it: write it by hand`,
		);
	}
	return joinedText(parts);
}

/**
 * The expression of a text of parts, each the expression of a string or of a value that Pug
 * writes as nothing when there is none.
 * @param parts
 */
function joinedText(parts) {
	const joined = [];
	for (const part of parts) {
		const last = joined.at(-1);
		if (part.startsWith('"') && last?.startsWith('"')) {
			joined[joined.length - 1] = JSON.stringify(JSON.parse(last) + JSON.parse(part));
		} else joined.push(part);
	}
	if (joined.length === 0) return '""';
	const [only] = joined;
	if (joined.length === 1 && !only.startsWith('(')) return only;
	return `[${joined.join(', ')}].join('')`;
}

/**
 * Whether the walk is after a line of HTML that opens an element whose content is text
 * (`| <script>`), and before the one that closes it.
 * @param ctx
 */
function inRawText(ctx) {
	return TEXT_ELEMENTS.has(ctx.raw);
}

/**
 * Whether what is given to the `block` of a mixin comes to be in one of the elements, through
 * the mixins that it hands the block on to.
 * @param elements the names of the elements
 * @param nodes the nodes of the mixin
 * @param file its file
 * @param mixins those that its calls may name
 * @param within whether the nodes are in such an element already
 * @param seen the mixins that were followed
 */
function blockIn(elements, nodes, file, mixins, within = false, seen = new Set()) {
	const walk = (n, inside) => {
		if (!n || typeof n !== 'object') return false;
		if (Array.isArray(n)) return n.some((c) => walk(c, inside));
		if (n.type === 'MixinBlock') return inside;
		if (n.type === 'Include') {
			const abs = includedFile(n, file);
			const { ast } = convertFile(abs);
			return blockIn(elements, ast?.nodes ?? [], abs, mixins, inside, seen);
		}
		if (n.type === 'Mixin') {
			if (!n.call || !writesBlock(n.block?.nodes ?? [], file)) return false;
			if (walk(n.block.nodes, inside)) return true;
			const called = mixins.get(component(n.name));
			if (!called || seen.has(called.def)) return false;
			seen.add(called.def);
			return blockIn(
				elements,
				called.def.block?.nodes ?? [],
				called.file,
				new Map([...mixins, ...(converted.get(called.file)?.reachable ?? [])]),
				false,
				seen,
			);
		}
		const below = inside || (n.type === 'Tag' && elements.has(n.name.toLowerCase()));
		return ['block', 'consequent', 'alternate', 'nodes'].some((key) =>
			walk(n[key], below),
		);
	};
	return walk(nodes, within);
}

/**
 * Where a layout writes a block.
 * @param layout the file, which is converted
 * @param name the name of the block
 * @returns whether one of the places is in an element whose content is text (`asText`), or
 * in a `pre`
 */
function slotPlace(layout, name) {
	const scope = closureOf(path.resolve(layout), renders);
	const sites = blockSites.filter((site) => site.name === name && scope.has(site.unit));
	return {
		asText: sites.some((site) => site.asText),
		pre: sites.some((site) => site.pre),
	};
}

/**
 * Writes the body of an `each`, with the names that it binds in scope.
 * @param n
 * @param ctx
 * @param write
 * @returns `obj`, what is looped over; `inner`, what `write` gives; `params`, the names of
 * the value and the key; `leave`, which puts the scope back once more (after its `else`)
 */
function loopOf(n, ctx, write) {
	const added = [n.val, n.key].filter(Boolean);
	// Pug declares them before it reads what it loops over.
	const read = namesIn(n.obj);
	const itself = added.find((name) => read.has(name));
	if (itself !== undefined) {
		throw new Error(
			`each ${itself} reads the name that it binds (Pug reads no value there): write it by hand`,
		);
	}
	const obj = use(n.obj, ctx);
	const before = new Set(ctx.declared);
	// Pug writes the body in a function of its own, which keeps its `var`.
	const lostBefore = new Set(ctx.lost);
	for (const a of added) {
		ctx.declared.add(a);
		ctx.loopVars.add(a);
		ctx.lost.delete(a);
	}
	const hiding = new Set(ctx.overLoop);
	for (const a of added) if (before.has(a)) ctx.overLoop.add(a);
	ctx.scope.push(added);
	ctx.nesting++;
	const inner = write();
	ctx.nesting--;
	ctx.scope.pop();
	ctx.overLoop = hiding;
	const leave = () => {
		ctx.declared = new Set([...before, ...ctx.undeclared]);
		ctx.lost = new Set(lostBefore);
	};
	leave();
	// A parameter that the body does not read is an error of `noUnusedParameters`: the
	// key goes, and the value starts with an underscore.
	const reads = (name) => isIdentifierUsed(inner ?? '', name);
	const params = [reads(n.val) ? n.val : `_${n.val}`];
	if (n.key && reads(n.key)) params.push(n.key);
	return { obj, inner, params, leave };
}

/**
 * What Pug writes for the nodes, as expressions of strings: `=` and `#{}` escaped, `!=` and
 * `!{}` not, and nothing for no value.
 * @param nodes
 * @param ctx
 * @returns `undefined` when a node writes something else than text
 */
function textParts(nodes, ctx) {
	const parts = [];
	for (const k of nodes) {
		if (k.unread) continue;
		if (k.type === 'Text') parts.push(JSON.stringify(k.val));
		else if (k.type === 'Code' && k.buffer && !k.block) {
			const value = written(k.val, ctx);
			if (k.mustEscape) {
				ctx.usesEscape = true;
				parts.push(`_escape(${value})`);
			} else parts.push(`(${value})`);
		} else if (k.type === 'Comment' || k.type === 'BlockComment') {
			const text = k.type === 'Comment' ? `<!--${k.val}-->` : blockCommentText(k, ctx);
			parts.push(JSON.stringify(text));
		} else if (k.type === 'RawInclude') {
			const value = rawInclude(k, ctx);
			if (value !== undefined) parts.push(value);
		} else if (k.type === 'Each' && !k.alternate) {
			const { obj, inner, params } = loopOf(k, ctx, () => {
				const body = textParts(k.block.nodes, ctx);
				return body && joinedText(body);
			});
			if (inner === undefined) return;
			ctx.usesEach = true;
			parts.push(
				`_eachOf(${obj})
					.map(([${params.join(', ')}]: any) => ${inner})
					.join('')`,
			);
		} else if (k.type === 'Conditional') {
			const test = use(k.test, ctx);
			ctx.nesting++;
			const then = textParts(k.consequent.nodes, ctx);
			const otherwise = k.alternate ? textParts(branchOf(k.alternate), ctx) : [];
			ctx.nesting--;
			if (then === undefined || otherwise === undefined) return;
			parts.push(`(${test}) ? ${joinedText(then)} : ${joinedText(otherwise)}`);
		} else if (COMPONENT_NODES.has(k.type)) {
			// What a component returns is the text of its variant (`children`).
			const jsx = node(k, ctx, 0).join('\n').trim();
			if (jsx !== '') parts.push(`String((<>${jsx}</>) as any)`);
		} else if (
			k.type === 'Tag' &&
			!k.selfClosing &&
			!PRETTY &&
			!VOID.has(k.name) &&
			k.attrs.length === 0 &&
			k.attributeBlocks.length === 0
		) {
			// The runtime does not write an attribute, or the end of a `br`, as Pug does: one
			// that has it is not text.
			const body = textParts(k.block?.nodes ?? [], ctx);
			if (body === undefined) return;
			parts.push(JSON.stringify(`<${k.name}>`), ...body, JSON.stringify(`</${k.name}>`));
		} else return;
	}
	return parts;
}

/**
 * A `//` comment with a block, as Pug writes it.
 * @param n
 * @param ctx
 */
function blockCommentText(n, ctx) {
	// Pug reads the block of a comment as text, but still runs `#{...}` in it.
	if (n.block.nodes.some((t) => t.type !== 'Text')) {
		throw new Error(
			'a `//` comment has interpolation in its block, which Pug runs: write it by hand',
		);
	}
	const comment = `${n.val}${n.block.nodes.map((t) => t.val).join('')}`;
	return `<!--${comment}${PRETTY && !ctx.pre ? '\n' : ''}-->`;
}

/**
 * The text of an include of a file that is not Pug, as an expression.
 * @param n
 * @param ctx
 * @returns `undefined` for one that is refused, which fails the run
 */
function rawInclude(n, ctx) {
	// A file that is not Pug is put in as it is. One of the data directory is already a
	// value of `data` (its name without the extension).
	const p = n.file.path;
	const abs = p.startsWith('/')
		? path.join(libs, p)
		: path.resolve(path.dirname(ctx.file), p);
	const file = path.resolve(abs);
	// Pug fails on it as well, wherever it is.
	if (!existsSync(file)) {
		refuse(ctx.unit, file, () => 'does not exist');
		return;
	}
	const refuseHere = (why) => ctx.refusals.push(refuse(ctx.unit, file, why));
	// Neither an @include nor a copy would run a filter (`include:markdown`).
	if (n.filters?.length > 0) {
		const names = n.filters.map((f) => `:${f.name}`).join(' ');
		refuseHere(
			() =>
				`is included with a filter (${names}), which is not applied: write it by hand`,
		);
		return;
	}
	// Only a text file right in the data directory is its text in `data` (RFC section
	// 3.2): any other file of it is a file like the rest.
	if (
		path.dirname(file) === path.resolve(libs, 'data') &&
		!path.basename(file).startsWith('.') &&
		['.html', '.htm', '.txt'].includes(path.extname(file))
	) {
		const key = path.basename(abs, path.extname(abs));
		return `(props.data as any)[${JSON.stringify(key)}]`;
	}
	// The preset reads a path that starts with `/` from its root.
	// The project may be named by a relative path (`.`): both sides are absolute.
	const underRoot =
		INCLUDE_ROOT !== undefined && file.startsWith(INCLUDE_ROOT + path.sep);
	if (isCopy(file)) {
		// The TSX keeps the text of the day of the conversion.
		let why =
			'--include-comment=<root> writes an @include of the includeComment preset instead';
		if (INCLUDE_ROOT !== undefined) {
			why = underRoot
				? '--copy names it'
				: 'it is not under the root of --include-comment';
		}
		copyWarnings.add(
			`${path.relative(srcRoot, ctx.file)}: the text of ${path.relative(srcRoot, abs)} is copied in, and a later edit of it does not reach the output (${why})`,
		);
		// With a character of the private use area, so that no text of a template is one.
		const mark = `/*\uE000kdcopy:${copies.push(file) - 1}*/`;
		return `${mark}${JSON.stringify(readFileSync(abs, 'utf8'))}`;
	}
	if (ctx.text > 0) {
		refuseHere(readAsText);
		return;
	}
	if (underRoot) {
		addTo(atIncludes, ctx.unit, file);
		const fromRoot = path.relative(INCLUDE_ROOT, file).split(path.sep).join('/');
		return JSON.stringify(`<!-- @include(/${fromRoot}) -->`);
	}
	refuseHere((name) => {
		const copy = `copy it in with --copy=${name}`;
		// No root reaches out of the project.
		if (name.startsWith('..')) return `is outside of the project: ${copy}`;
		return INCLUDE_ROOT === undefined
			? `would be copied in as it is today: name a root with --include-comment=<root>, or ${copy}`
			: `is not under the root of --include-comment: name a parent of both as the root, or ${copy}`;
	});
}

/**
 * Whether the nodes have a `block` that a file which extends theirs can replace.
 * @param nodes
 */
function hasBlocks(nodes) {
	return nodes.some(
		(n) =>
			n.type === 'NamedBlock' ||
			['block', 'consequent', 'alternate'].some(
				(key) => n[key] && hasBlocks(n[key].nodes ?? [n[key]]),
			),
	);
}

/**
 * A local as an attribute of a component. A name that is a key of `PageProps` is spread,
 * as its value need not have the type of the key.
 * @param name
 * @param ctx
 */
function propAttribute(name, ctx) {
	return PROP_NAMES.has(name) && !ctx.shadowed.has(name)
		? `{...({ ${name} } as any)}`
		: `${name}={${name}}`;
}

/**
 * The locals that have the name of a data file, inside of the data: what reads such a name
 * reads it from there.
 * @param names
 */
function passedData(names) {
	const own = names.filter((name) => DATA_VARS.has(name));
	return own.length > 0
		? [`{...({ data: { ...(props as any).data, ${own.join(', ')} } } as any)}`]
		: [];
}

/**
 *
 * @param n
 * @param ctx
 * @param depth
 */
function node(n, ctx, depth) {
	const pad = indent(depth);
	switch (n.type) {
		case 'Comment': {
			// `// text` is an HTML comment in the page (`//-` is not); JSX cannot
			// write one, so it is written as markup.
			ctx.rt.add('html');
			// Pug's `pretty` starts a comment on a new line.
			const lead = PRETTY && !ctx.pre ? [`${pad}{"\\n"}`] : [];
			return [...lead, `${pad}{html(${JSON.stringify(`<!--${n.val}-->`)})}`];
		}
		case 'BlockComment': {
			ctx.rt.add('html');
			const lead = PRETTY && !ctx.pre ? [`${pad}{"\\n"}`] : [];
			return [...lead, `${pad}{html(${JSON.stringify(blockCommentText(n, ctx))})}`];
		}
		case 'Doctype': {
			return [];
		}
		case 'Text': {
			const inText = inRawText(ctx);
			trackRawText(n.val, ctx);
			const t = n.val;
			if (inText || /</.test(t)) {
				// A line of HTML written in the template (`<meta ...>`, `<!--#include ...-->`).
				ctx.rt.add('html');
				return [`${pad}{html(${JSON.stringify(t)})}`];
			}
			// In `pre` / `textarea` the line breaks and the indentation are the text:
			// bare JSX text would lose the white space at the edges of each line, and
			// the `\n` nodes of a `.` block or of `|` lines would turn into a space.
			if (ctx.pre > 0) {
				// An entity (`&lt;`) is what Pug passed on as it was; a string would show the `&`.
				if (/&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);/.test(t)) {
					ctx.rt.add('html');
					return [`${pad}{html(${JSON.stringify(t)})}`];
				}
				return [`${pad}{${JSON.stringify(t)}}`];
			}
			if (t.trim() === '' && t.includes('\n')) return [`${pad}{' '}`];
			return [`${pad}${spacedText(n)}`];
		}
		case 'Code': {
			// Buffered output.
			const expr = written(n.val, ctx);
			if (!n.mustEscape) {
				// Raw HTML next to other children: the helper of kamado/jsx.
				ctx.rt.add('html');
				return [`${pad}{html(${expr})}`];
			}
			if (inRawText(ctx)) {
				ctx.rt.add('html');
				ctx.usesEscape = true;
				return [`${pad}{html(_escape(${expr}))}`];
			}
			const tree = expressionTree(mapExpr(n.val));
			if (!showsOtherwise(tree)) return [`${pad}{${expr}}`];
			return [`${pad}{String(${mayBeNothing(tree) ? `(${expr}) ?? ''` : expr})}`];
		}
		case 'Tag': {
			if (!n.dynamic && /^[A-Z]/.test(n.name)) {
				throw new Error(
					`<${n.name}> starts with a capital letter, which JSX reads as a component: write it by hand`,
				);
			}
			const attrs = attrsOf(n, ctx);
			// Pug writes a page in the order it was written: nothing moves into the
			// head, form controls keep the order of their attributes and so does the
			// `selected` of an option (a `defaultValue` on the select would move it last).
			if (n.name === 'html') attrs.push('static');
			const open = attrs.length > 0 ? `${n.name} ${attrs.join(' ')}` : n.name;
			const kids = n.block ? n.block.nodes : [];
			// Pug's `pretty` writes a line break before every tag that is not inline
			// and before the closing tag of one with a block inside; it is white space
			// that survives into the page, so it is written out.
			const lead = PRETTY && !ctx.pre && !PUG_INLINE.has(n.name) ? [`${pad}{"\\n"}`] : [];
			const tail =
				lead.length > 0 &&
				!canInline(kids) &&
				// Text-only elements: the white space is not part of their text.
				!['script', 'style', 'title', 'option', 'textarea', 'pre'].includes(n.name);
			if (VOID.has(n.name) && kids.length === 0) return [...lead, `${pad}<${open} />`];
			if (kids.length === 0) return [...lead, `${pad}<${open}></${n.name}>`];
			const asText = TEXT_ELEMENTS.has(n.name.toLowerCase());
			if (asText) {
				const element = textElement(n, open, kids, ctx);
				if (element !== undefined) return [...lead, `${pad}${element}`];
			}
			// A sole unescaped value.
			if (
				kids.length === 1 &&
				kids[0].type === 'Code' &&
				kids[0].buffer &&
				!kids[0].mustEscape
			) {
				return [
					...lead,
					`${pad}<${open} dangerouslySetInnerHTML={{ __html: ${written(kids[0].val, ctx)} }} />`,
				];
			}
			const sensitive = n.name === 'pre' || n.name === 'textarea';
			if (sensitive) ctx.pre++;
			if (asText) ctx.text++;
			const parts = children(kids, ctx, depth + 1);
			if (asText) ctx.text--;
			if (sensitive) ctx.pre -= 1;
			if (tail) parts.push(`${indent(depth + 1)}{"\\n"}`);
			return [...lead, `${pad}<${open}>`, ...parts, `${pad}</${n.name}>`];
		}
		case 'NamedBlock': {
			blockSites.push(blockSite(ctx, n.name));
			// In a layout: a block of code gives defaults for what a page passes, any
			// other block is what the page puts in `slots`, or the default.
			const code = n.nodes;
			const onlyCode =
				code.length > 0 && code.every((k) => k.type === 'Code' && !k.buffer);
			if (n.name === 'vars' || onlyCode) {
				assertDeclarationsOnly(code);
				for (const k of code) {
					const mapped = mapExpr(k.val);
					const program = acorn.parse(mapped, { ecmaVersion: 'latest' });
					for (const st of program.body) {
						for (const d of st.declarations) {
							const init = d.init
								? use(mapped.slice(d.init.start, d.init.end), ctx)
								: 'undefined';
							ctx.declared.add(d.id.name);
							// One that only a mixin reads is left out: the types refuse an unused local.
							ctx.hoisted.push({
								code: `const { ${d.id.name} = ${init} } = props as any;`,
								names: [d.id.name],
								sideEffects: mayDoSomething(d.init),
							});
						}
					}
				}
				// What a page gives for a block of another name is shown.
				return n.name === 'vars'
					? []
					: [`${pad}{(props as any).slots?.[${JSON.stringify(n.name)}]}`];
			}
			const inner = block(n.nodes, ctx, depth + 1);
			return [
				`${pad}{(props as any).slots?.[${JSON.stringify(n.name)}] ?? (\n${inner}\n${pad})}`,
			];
		}
		case 'InterpolatedTag': {
			// `#{tag}`: a component whose type is the string in a variable; the
			// runtime accepts a string type as React does.
			const expr = use(n.expr, ctx);
			// The name is known only at the build, and may be that of an element read as text.
			ctx.text++;
			const inner = node(
				{ ...n, type: 'Tag', name: 'DynTag', dynamic: true },
				ctx,
				depth + 2,
			);
			ctx.text--;
			return [
				`${pad}{(() => {`,
				`${pad}\tconst DynTag: any = ${expr};`,
				`${pad}\treturn (`,
				`${pad}\t<>`,
				...inner,
				`${pad}\t</>`,
				`${pad}\t);`,
				`${pad}})()}`,
			];
		}
		case 'Conditional': {
			const condition = use(n.test, ctx);
			const test = `(${condition})`;
			ctx.nesting++;
			const cons = block(n.consequent.nodes, ctx, depth + 1);
			if (!n.alternate) {
				ctx.nesting--;
				// `!!`: a Pug `if` prints nothing for `0`, while `0 && x` is `0` in JSX. A
				// condition that is a boolean already needs none.
				const bool = booleanCondition(condition, acorn);
				return [`${pad}{${bool ?? `!!${test}`} && (\n${cons}\n${pad})}`];
			}
			// `else if` is another conditional: its expression, without the braces
			// that would make it a child.
			const alt =
				n.alternate.type === 'Block'
					? block(n.alternate.nodes, ctx, depth + 1)
					: `${indent(depth + 1)}${node(n.alternate, ctx, depth + 1)
							.join('\n')
							.trim()
							.slice(1, -1)}`;
			ctx.nesting--;
			return [`${pad}{${test} ? (\n${cons}\n${pad}) : (\n${alt}\n${pad})}`];
		}
		case 'Case': {
			// A `switch` in a function, which Pug compiles to as well: a `when` without a
			// block falls through, and the value is evaluated once. The value is an `any`:
			// a constant would make the other cases errors of the types.
			const value = use(n.expr, ctx);
			// A name the template does not use: a variable of its own would be hidden.
			let subject = '_case';
			while (ctx.declared.has(subject) || readsName([n], subject, ctx.file, ctx.mixins)) {
				subject += '_';
			}
			const lines = [`${pad}{((${subject}: any) => {`, `${pad}\tswitch (${subject}) {`];
			ctx.nesting++;
			for (const when of n.block.nodes) {
				const label =
					when.expr === 'default' ? 'default' : `case ${whenValue(when, ctx)}`;
				if (!when.block) {
					lines.push(`${pad}\t\t${label}:`);
					continue;
				}
				const nodes = withoutBreaks(when.block.nodes);
				const result =
					nodes.length === 0
						? `${pad}\t\t\treturn null;`
						: `${pad}\t\t\treturn (\n${block(nodes, ctx, depth + 4)}\n${pad}\t\t\t);`;
				// Braces, which `unicorn/switch-case-braces` asks for.
				lines.push(`${pad}\t\t${label}: {`, result, `${pad}\t\t}`);
			}
			ctx.nesting--;
			if (!n.block.nodes.some((when) => when.expr === 'default')) {
				lines.push(`${pad}\t\tdefault: {`, `${pad}\t\t\treturn null;`, `${pad}\t\t}`);
			}
			lines.push(`${pad}\t}`, `${pad}})(${value})}`);
			return lines;
		}
		case 'Each': {
			const { obj, inner, params, leave } = loopOf(n, ctx, () =>
				block(n.block.nodes, ctx, depth + 2),
			);
			// What is looped over is known at the run: Pug loops over an array by index and
			// over an object by key, and `.map` is the array's alone.
			ctx.usesEach = true;
			const mapped = (entries) =>
				`${entries}.map(([${params.join(', ')}]: any) => (\n${inner}\n${pad}))`;
			if (n.alternate) {
				// `each ... else`: the block that shows when there is nothing to loop over.
				// What is looped over is read once. It is in the function of the loop, which keeps
				// its `var` too.
				ctx.nesting++;
				const other = block(n.alternate.nodes, ctx, depth + 2);
				ctx.nesting--;
				leave();
				return [
					`${pad}{(() => {\n${pad}\tconst _entries = _eachOf(${obj});\n${pad}\treturn _entries.length ? ${mapped('_entries')} : (\n${other}\n${pad}\t);\n${pad}})()}`,
				];
			}
			return [`${pad}{${mapped(`_eachOf(${obj})`)}}`];
		}
		case 'Include': {
			const abs = includedFile(n, ctx.file);
			const info = convertFile(abs);
			renderUnit(ctx, abs);
			// It calls its own mixins, and those of the files that it includes.
			assertCalleeInReach(
				ctx,
				info.ast?.nodes ?? [],
				abs,
				[],
				new Map([...ctx.mixins, ...(info.reachable ?? [])]),
			);
			for (const name of info.declares ?? []) ctx.includedDecls.add(name);
			// The mixins of the files that the file includes are imported from those, when
			// they are called.
			for (const [name, m] of info.reachable ?? []) {
				// Those at the top of a file of mixins come with `info.mixins`.
				const hidden = m.inner || m.unexported;
				if (m.file === abs && !hidden) continue;
				if (ctx.mixins.get(name)?.file === ctx.file) continue;
				ctx.mixins.set(name, {
					...m,
					lazy: true,
					outer: hidden,
					ofLayout: false,
					inLoop: ctx.scope.flat(),
				});
			}
			if (info.mixins.length > 0) {
				// A file of mixins is imported by name, and renders nothing where it is included.
				const mixinSpec = specOf(ctx.file, abs);
				for (const m of info.mixins) {
					importNamed(ctx, mixinSpec, m.name);
					// One that the file defines itself stays its own (`assertOwnDefinitionLast`).
					if (ctx.mixins.get(m.name)?.file !== ctx.file) {
						ctx.mixins.set(m.name, { ...m, inLoop: ctx.scope.flat() });
					}
				}
				// A file that also writes markup shows it where it is included.
				if (!info.hasBody) return [];
			}
			// The default export of a file of mixins is named apart from them.
			const name = info.hasBody ? `${pascal(abs)}Body` : pascal(abs);
			const spec = specOf(ctx.file, abs);
			const variant = variantAt(ctx);
			let tag;
			if (variant === '') {
				tag = localName(ctx, spec, name, true);
				ctx.imports.set(tag, spec);
			} else {
				requestVariant(variant, abs, BODY);
				importNamed(ctx, spec, name + variant);
				tag = localName(ctx, spec, name + variant);
			}
			// Locals the included file may use travel as props.
			const locals = [...ctx.declared];
			const attrs = [
				...locals.filter((l) => !DATA_VARS.has(l)).map((l) => propAttribute(l, ctx)),
				...passedData(locals),
			];
			// The blocks of the layout around do not reach a file that extends one of its own. A
			// page is given blocks when it has ones that another page can replace.
			if (
				(!inPages(ctx.file) || hasBlocks(converted.get(ctx.file)?.ast?.nodes ?? [])) &&
				info.ast?.nodes.some((c) => c.type === 'Extends')
			) {
				attrs.push('slots={undefined}');
			}
			return [`${pad}<${[tag, '{...props}', ...attrs].join(' ')} />`];
		}
		case 'RawInclude': {
			ctx.rt.add('html');
			const text = rawInclude(n, ctx);
			return text === undefined ? [] : [`${pad}{html(${text})}`];
		}
		case 'Mixin': {
			// A definition is a component of the module (`innerMixins`): it writes nothing here.
			// One that `innerMixins` did not find would be lost.
			if (!n.call) {
				if (!ctx.mixins.has(component(n.name))) {
					throw new Error(
						`the mixin ${n.name} is defined where the converter does not look for one: write it by hand`,
					);
				}
				return [];
			}
			const mixin = ctx.mixins.get(component(n.name));
			if (!mixin) throw new Error(`+${n.name} is called in ${ctx.file} but not included`);
			assertCalleeInReach(ctx, mixin.def.block?.nodes ?? [], mixin.file, mixin.params);
			if (mixin.lazy && mixin.file !== ctx.file) {
				if (mixin.inner || mixin.unexported) ctx.needs.push([mixin.file, mixin.name]);
			}
			if (mixin.chain || mixin.outer)
				ctx.chainCalls.push({ mixin, loops: ctx.scope.flat() });
			if (mixin.file !== ctx.file) ctx.importedCalls.push(mixin);
			// The loops around the call of a mixin defined below the top (`assertNoHiddenReads`).
			if (mixin.inner) {
				mixin.loopsAround ??= new Set();
				for (const names of ctx.scope)
					for (const name of names) mixin.loopsAround.add(name);
			}
			// The arguments, split where acorn says they are.
			const source = `[${n.args ?? ''}]`;
			const list = n.args
				? acorn.parseExpressionAt(source, 0, { ecmaVersion: 'latest' }).elements
				: [];
			const takesRest = mixin.params.at(-1)?.rest === true;
			if (
				(!takesRest && list.length > mixin.params.length) ||
				list.some((e) => e.type === 'SpreadElement')
			) {
				throw new Error(
					`+${n.name} in ${ctx.file} is called with more arguments than it declares (or a spread): write it by hand`,
				);
			}
			if ((n.attributeBlocks ?? []).length > 0) {
				throw new Error(`+${n.name} in ${ctx.file} has &attributes: write it by hand`);
			}
			const readsAttributes = namesReadBelow(
				mixin.def.block?.nodes ?? [],
				mixin.file,
			).has('attributes');
			if (n.attrs?.length > 0 && readsAttributes) {
				throw new Error(
					`+${n.name} in ${ctx.file} is called with attributes, which the mixin reads: write it by hand`,
				);
			}
			const given = list.map((e) => use(source.slice(e.start, e.end), ctx));
			const locals = [...ctx.declared].filter(
				(d) => passesLoopName(ctx, mixin, d) && passesName(ctx, mixin, d),
			);
			// A name twice is an error of the types (and the last one wins): an argument
			// takes the place of the local of the same name.
			const named = new Map(
				locals.filter((l) => !DATA_VARS.has(l)).map((l) => [l, propAttribute(l, ctx)]),
			);
			const spreads = [];
			// The attributes of the parameters: after a spread, which would take their place.
			const ofParams = new Set();
			const set = (attr, value) => {
				named.set(attr, `${attr}={${value}}`);
				ofParams.add(attr);
			};
			// A parameter that the call does not give is undefined in Pug, while the props of
			// the caller, spread into the call, may hold a value under its name.
			const empty = new Set();
			const hasBlock = (n.block?.nodes.length ?? 0) > 0;
			for (const [i, p] of mixin.params.entries()) {
				for (const key of p.keys ?? []) {
					named.delete(key);
					empty.add(key);
				}
				const attr = p.prop ?? p.name;
				// The rest of the arguments is an array, empty when there is none.
				if (p.rest) set(attr, `[${given.slice(i).join(', ')}]`);
				if (p.rest || i < given.length || !attr) continue;
				// A block is given as `children`, which would be written twice.
				if (attr === 'children' && hasBlock) continue;
				set(attr, 'undefined');
			}
			// Pug gives every mixin the object of its attributes.
			if (readsAttributes) set('attributes', '{}');
			// A mixin that writes a block takes none from the props of the caller, which only
			// a component that may be rendered with one has.
			if (
				!hasBlock &&
				(ctx.within || !inPages(ctx.file)) &&
				writesBlock(mixin.def.block?.nodes ?? [], mixin.file)
			) {
				set('children', 'undefined');
			}
			for (const [i, g] of given.entries()) {
				const p = mixin.params[i];
				if (!p || p.rest) continue;
				if (p.pattern && !p.array) {
					spreads.push(`{...(${g})}`);
					// The spread sets these names: writing them before it is an error of the
					// types (TS2783), and changes nothing.
					for (const key of literalKeys(g, acorn)) {
						if (!ofParams.has(key)) named.delete(key);
						empty.delete(key);
					}
				} else {
					set(p.prop ?? p.name, g);
				}
			}
			// The keys of a pattern are left empty by a spread of their own: an attribute
			// before the spread of a typed object that has the key is an error (TS2783).
			const blank = [];
			if (empty.size > 0) {
				const entries = [...empty].map(
					(k) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: undefined`,
				);
				blank.push(`{...({ ${entries.join(', ')} })}`);
			}
			const late = (attr) => spreads.length > 0 && ofParams.has(attr);
			const attributes = [
				...passedData(locals),
				...blank,
				...[...named].filter(([attr]) => !late(attr)).map(([, code]) => code),
				...spreads,
				...[...named].filter(([attr]) => late(attr)).map(([, code]) => code),
			].join(' ');
			// A mixin of another file is imported from its module, which may be under another
			// name than it is exported with.
			const from = mixin.file === ctx.file ? undefined : specOf(ctx.file, mixin.file);
			const variant = variantAt(ctx);
			const exported = mixin.name + variant;
			requestVariant(variant, mixin.file, mixin.name);
			let tag = exported;
			if (from !== undefined) {
				importNamed(ctx, from, exported);
				tag = localName(ctx, from, exported);
			}
			renderUnit(ctx, mixinUnit(mixin.file, mixin.name));
			const open = `${tag} {...props}${attributes ? ' ' + attributes : ''}`;
			if (n.block && n.block.nodes.length > 0) {
				// The block of the call is what the mixin's `block` writes.
				const caller = ctx.unit;
				const of = mixinUnit(mixin.file, mixin.name);
				const content = `${caller}\0block:${of}:${ctx.text > 0}`;
				renderUnit(ctx, content);
				addTo(callContents, caller, content);
				blockContents.push({ unit: content, name: '', of });
				ctx.unit = content;
				// Pug writes the block in a function of its own: what it declares stays in it.
				// The statements of it are a function already (`nesting`), which takes their
				// names out of the scope: what it loses is not lost here.
				const lost = new Set(ctx.lost);
				const blockIsIn = (elements) =>
					blockIn(elements, mixin.def.block?.nodes ?? [], mixin.file, ctx.mixins);
				const asText = blockIsIn(TEXT_ELEMENTS);
				const pre = blockIsIn(PRE);
				if (asText) ctx.asText++;
				if (pre) ctx.pre++;
				ctx.nesting++;
				const inner = children(n.block.nodes, ctx, depth + 1);
				ctx.nesting--;
				if (asText) ctx.asText--;
				if (pre) ctx.pre--;
				ctx.lost = lost;
				ctx.unit = caller;
				return [`${pad}<${open}>`, ...inner, `${pad}</${tag}>`];
			}
			return [`${pad}<${open} />`];
		}
		case 'Filter': {
			// `:name` with a function of that name that reads `data/<name>.html`
			// (a `filters.cjs` of the data directory): the file is the value of `data`.
			if (!existsSync(path.join(libs, 'data', `${n.name}.html`))) {
				throw new Error(
					`filter :${n.name} in ${ctx.file} has no data/${n.name}.html: write it by hand`,
				);
			}
			ctx.rt.add('html');
			return [`${pad}{html((props as any).data[${JSON.stringify(n.name)}])}`];
		}
		case 'MixinBlock': {
			blockSites.push(blockSite(ctx, ''));
			return [`${pad}{(props as any).children}`];
		}
		default: {
			throw new Error(`unsupported pug node ${n.type} in ${ctx.file}`);
		}
	}
}

/**
 *
 * @param dir
 * @param fn
 */
function walkDir(dir, fn) {
	for (const e of readdirSync(dir)) {
		const p = path.join(dir, e);
		if (statSync(p).isDirectory()) walkDir(p, fn);
		else fn(p);
	}
}
const failures = [];
walkDir(path.join(srcRoot, '__assets'), (f) => {
	if (!f.endsWith('.pug') || SKIPS.some((text) => f.includes(text))) return;
	try {
		convertFile(f);
	} catch (error) {
		// A file nothing includes may be broken: it is reported, and a page that fails fails
		// the run. An include that is refused is not such a failure: it fails the run from
		// any file (`--skip` leaves the file out).
		converted.delete(f);
		failures.push([f, error.message.split('\n')[0]]);
	}
});
// What was called inside of a `pre` or a text element, and a mixin inside of a tag that another
// module calls, are converted again with the component for it and with its export. That file may
// ask for more, of itself or of another file: until nothing new is asked.
const askedDone = new Map();
// What that lost had been converted, and the files that import it with it.
const lost = [];
for (let again = true; again;) {
	again = false;
	const needs = [...Object.values(variantNeeds), exportNeeds];
	for (const file of new Set(needs.flatMap((of) => [...of.keys()]))) {
		let asked = 0;
		for (const of of needs) asked += of.get(file)?.size ?? 0;
		if (askedDone.get(file) === asked || !converted.has(file)) continue;
		askedDone.set(file, asked);
		converted.delete(file);
		try {
			convertFile(file);
		} catch (error) {
			// What a call imports from it is not written: the run fails, whatever the file is.
			converted.delete(file);
			outputs.delete(outFileOf(file));
			const message = error.message.split('\n')[0];
			failures.push([file, message]);
			lost.push([file, message]);
			process.exitCode = 1;
		}
		again = true;
	}
}
// A file that refers to one that was not converted is not converted either: the loop takes
// what it adds to `lost` too.
for (const [file, message] of lost) {
	const target = outFileOf(file);
	for (const source of converted.keys()) {
		const outFile = outFileOf(source);
		if (!importsOf(outFile, outputs.get(outFile)).includes(target)) continue;
		outputs.delete(outFile);
		converted.delete(source);
		failures.push([source, message]);
		lost.push([source, message]);
	}
}
// The name of a layout has no extension (RFC §6), and the `.pug` that a sidecar `.json` or the
// front matter of a page names became a component: the name without `.pug` is written in a
// copy of the file under `<out>`, where the source is not touched. The rest of the file stays
// as it was, so that nothing else in a diff against the source moves. A name that no converted
// file ends with is written the same (the component may be written by hand) and warned of.
const converters = [...converted.keys()].map((f) => f.split(path.sep).join('/'));
const layoutRewritten = [];
/**
 * Writes the copy of a file whose `layout` names a `.pug` to the output.
 * @param file - The file in the project
 * @param name - The `layout` it has, with `.pug`
 * @param text - The text of the file with the name rewritten
 */
function writeLayoutCopy(file, name, text) {
	const rel = path.relative(srcRoot, file);
	const copy = path.join(outRoot, rel);
	mkdirSync(path.dirname(copy), { recursive: true });
	writeFileSync(copy, text);
	layoutRewritten.push(rel);
	// A name may start with `/` or `./`: what is looked for is the path it ends with.
	const tail = name.replace(/^(?:\.?\/)+/, '');
	if (!converters.some((c) => c.endsWith(`/${tail}`))) {
		warnings.add(`${rel}: layout "${name}" names no converted file`);
	}
}
/**
 * Where the text of the string that is the value of the top-level `layout` key of a JSON text
 * lies: the offsets of what is between its quotes (a `layout` of an object inside does not count).
 * With the key twice it is the last one, which `JSON.parse` reads.
 * @param text - The JSON text, which parses
 * @returns The offsets, or `undefined` when the key has no string as its value
 */
function topLevelLayout(text) {
	let found;
	const endOfString = (from) => {
		let end = from;
		while (text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
		return end;
	};
	let depth = 0;
	for (let i = 0; i < text.length; i++) {
		switch (text[i]) {
			case '"': {
				const end = endOfString(i + 1);
				if (depth === 1 && text.slice(i + 1, end) === 'layout') {
					const colon = /^\s*:\s*"/.exec(text.slice(end + 1));
					if (colon) {
						const start = end + 1 + colon[0].length;
						found = [start, endOfString(start)];
					}
				}
				i = end;
				break;
			}
			case '{':
			case '[': {
				depth++;
				break;
			}
			case '}':
			case ']': {
				depth--;
				break;
			}
		}
	}
	return found;
}
/**
 * Writes the copy of a sidecar JSON whose top-level `layout` names a `.pug`.
 * @param f - The JSON in the project
 */
function rewriteSidecarLayout(f) {
	const rel = path.relative(srcRoot, f);
	// A JSON is the sidecar of a page only with a page of its name next to it (`about.pug`,
	// `about.html`, `about.tsx`, `about.jsx`); any other is data, which is not read.
	const stem = f.slice(0, -'.json'.length);
	if (!['.pug', '.html', '.jsx', '.tsx'].some((ext) => existsSync(`${stem}${ext}`)))
		return;
	const text = readFileSync(f, 'utf8');
	let name;
	try {
		name = JSON.parse(text)?.layout;
	} catch {
		const named = /"layout"\s*:\s*"([^"\\]*\.pug)"/.exec(text)?.[1];
		if (named !== undefined) {
			warnings.add(`${rel}: not valid JSON, the layout "${named}" is not rewritten`);
		}
		return;
	}
	if (typeof name !== 'string' || !name.endsWith('.pug')) return;
	const at = topLevelLayout(text);
	if (at === undefined || !text.slice(at[0], at[1]).endsWith('.pug')) {
		warnings.add(`${rel}: the layout "${name}" is not rewritten`);
		return;
	}
	// Only `.pug` is cut from the text: no replacement string reads `$` in a name.
	writeLayoutCopy(f, name, text.slice(0, at[1] - 4) + text.slice(at[1]));
}
/**
 * Writes the copy of a page whose front matter has a `layout` that names a `.pug`.
 * @param f - The `.html` in the project
 */
function rewriteFrontMatterLayout(f) {
	const rel = path.relative(srcRoot, f);
	const text = readFileSync(f, 'utf8');
	// A byte order mark in front of the `---` is not a part of the front matter.
	const bom = text.startsWith(String.fromCodePoint(0xfe_ff)) ? 1 : 0;
	// The fences are the ones kamado reads (RFC section 4): spaces and tabs may end their lines,
	// and nothing may be between them (`---` and `---`), which is a front matter that is empty;
	// the first closing line closes it (`??`: the empty one is tried before one with lines).
	const front = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)??---[ \t]*(?=\r?\n|$)/.exec(
		text.slice(bom),
	)?.[0];
	if (front === undefined) return;
	const line =
		/^layout[ \t]*:[ \t]*(["']?)([^"'\s#][^"'\r\n#]*?\.pug)\1(?=[ \t]*(?:#.*)?\r?$)/m.exec(
			front,
		);
	if (!line) {
		// A `layout` of a form that is not read (a `#` in the name, a flow style): the page
		// would keep naming the `.pug`, and the build of v3 would not find the layout.
		if (/^layout[ \t]*:.*\.pug/m.test(front)) {
			warnings.add(`${rel}: the layout of the front matter is not rewritten`);
		}
		return;
	}
	const end = bom + line.index + line[0].length - line[1].length;
	writeLayoutCopy(f, line[2], text.slice(0, end - 4) + text.slice(end));
}
// An include in a text element may be in another component than the element: what each unit
// in one renders is in it too.
for (const unit of reachedByText()) {
	for (const file of atIncludes.get(unit) ?? []) refuse(unit, file, readAsText);
}
const printFailures = () => {
	for (const warning of warnings) console.log(`warning: ${warning}`);
	for (const [f, message] of failures)
		console.log(`not converted: ${path.relative(srcRoot, f)}: ${message}`);
};
/** Writes the output and says what was done. */
function writeOutput() {
	// A copy counts when an output has it: a mixin that nothing calls is left out.
	const copied = new Set();
	for (const [file, text] of outputs) {
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(
			file,
			text.replaceAll(/\/\*\uE000kdcopy:(\d+)\*\//g, (_, index) => {
				copied.add(copies[index]);
				return '';
			}),
		);
	}
	walkDir(path.join(srcRoot, '__assets'), (f) => {
		if (SKIPS.some((text) => f.includes(text))) return;
		switch (path.extname(f)) {
			case '.json': {
				rewriteSidecarLayout(f);
				break;
			}
			case '.html': {
				rewriteFrontMatterLayout(f);
				break;
			}
		}
	});
	// The pages use `<html static>` and may use `command` / `commandfor`: the types of
	// @types/react do not know them, so they are declared next to the pages.
	const declarations = path.join(outRoot, '__assets', 'kamado-jsx.d.ts');
	mkdirSync(path.dirname(declarations), { recursive: true });
	writeFileSync(declarations, jsxDeclarations());
	console.log([...converted].length, 'files converted');
	for (const rel of layoutRewritten) console.log(`layout rewritten: ${rel}`);
	for (const warning of copyWarnings) console.log(`warning: ${warning}`);
	printFailures();
	console.log(`copies of files that are not Pug: ${copied.size}`);
}
if (refused.size > 0) {
	printFailures();
	for (const line of refused) console.log(`refused: ${line}`);
	console.log(
		'nothing is written: an include above would be stale or lost in the output',
	);
	process.exitCode = 1;
} else {
	writeOutput();
	if (failures.some(([f]) => inPages(f))) process.exitCode = 1;
}
