import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { buildSync } from 'esbuild';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

// The converter is run on a small project, as it is run on a real one. It reads the Pug
// code with the packages of the project (`pug-lexer`, `pug-parser`, `acorn`; this
// repository has them as devDependencies, so the test project links them) and the tables
// of a build of kamado, so the test is skipped before `yarn build`.
const repo = path.resolve(import.meta.dirname, '..');
const dist = path.join(repo, 'packages', 'kamado', 'dist', 'jsx');
const available =
	existsSync(path.join(dist, 'attr-table.js')) &&
	existsSync(path.join(dist, 'index.d.ts'));

const FILES: Record<string, string> = {
	'__assets/htdocs/index.pug': `include /mixin/m.pug
- var lang = "en"
html(lang="ja")
	head
		meta(charset="UTF-8")
		title t
	body
		button(type="button" onclick="return false;" tabindex="-1") b
		table(border="0")
			tr
				td(colspan="2" style="color: red") c
		time(datetime="2026-01-02") d
		a(href="/x/" target=lang === "en" ? "_blank" : false rel=lang === "en" ? "noopener" : null) a
		input(maxlength="255" size="10" disabled=lang === "en" ? true : null)
		p(hidden="until-found") h
		- var on = true
		- var off = false
		div(data-x=true data-y=false aria-hidden=true aria-pressed=false data-z=on ? true : undefined data-w=off ? true : undefined data-n=0)
		div(hidden=on draggable=true spellcheck=false contenteditable=on)
		input(value=lang)
		link(⚠️="note" rel="stylesheet" href="/a.css")
		div(@click="go" :foo="x" 日本語="y" $foo="z")
		p tbody > tr
		if !off
			p negation
		if lang === "en" || lang === "ja"
			p comparison
		if items
			p any
		each item, index in items
			span= item
		each item in items
			span x
		each v, k in { a: "item", b: "label" }
			p #{k}=#{v}
		each v, i in ["x", "y"]
			p #{i}=#{v}
		- const sources = { a: 1 }
		p= sources.a
		each v in sources
			p= v
		else
			p none
		p= "x => y"
		- const fn = items.map(x => x)
		+a
		+card({ lang })
		include /component/c-static.pug
		include /data/frag.html
		script(type="application/ld+json").
			{
			  "a": 1
			}
		script.
			var a = 1;

			var b = 2;
		style.
			.a { color: red; }
			.b { color: blue; }
		script
			| var p = 1;
			| var q = 2;
		pre.
			line1
			  indented
			line3
		pre
			| a
			| b
		textarea.
			x
			  y
		pre
			| &lt;b&gt; a
		pre
			code.
				c1
				  c2
`,
	'__assets/_libs/mixin/m.pug': `mixin a
	p A
mixin b
	p B
mixin card({ lang = "ja" } = {})
	p= lang
`,
	'__assets/_libs/component/c-static.pug': `.c-static static
`,
	'__assets/_libs/mixin/k.pug': `- const X = { a: "item", b: "label" }
- const FROM = fromPage
- const PAIR = [X.a, X.b]
- const FROM_BLOCK = locals["x"]
- const UNUSED = { z: 1 }
- function pick(key) { return X[key] }
mixin lookup(k)
	p= X[k]
	p= pick(k)
mixin pair
	p= PAIR
mixin fromPageOnly
	p= FROM
`,
	'__assets/_libs/mixin/r.pug': `mixin reassign(options, size = 1)
	- options = options || {}
	- size += 1
	p= options.label
	p= size
mixin reassignPattern({ label = "a" } = {})
	- label = label + "b"
	p= label
mixin splitPattern({ label = "a", size } = {})
	- label = label + "b"
	p= label
	p= size
mixin splitNested(first, { head: { title, sub = 1 }, tail }, last = first)
	- title = title + "!"
	p= title
	p= sub
	p= tail
	p= last
mixin restPattern({ id, ...rest })
	- id = id + 1
	p= id
	p= rest.name
mixin restAssigned({ a, b = 1, ...others })
	- others = { ...others, b }
	p= a
	p= others.name
mixin restReader({ a, b = a, ...others })
	- a = a + 1
	p= b
	p= others.name
mixin restTaken({ id, _id, ...others })
	- id = id + _id
	p= id
	p= others.name
mixin restNested({ head: { title, sub }, ...others })
	- title = title + "!"
	p= title
	p= sub
	p= others.name
mixin nestedDefault({ head: { title, sub } = {}, tail })
	- title = title + "!"
	p= title
	p= sub
	p= tail
mixin shorthandDefault({ a, b = { a }, ...r })
	- a = a + 1
	p= b
	p= r.name
mixin functionDefault({ a, b = () => a, ...r })
	- a = a + 1
	p= b
	p= r.name
mixin blockDefault({ a, b = () => { const a = 1; return a }, ...r })
	- a = a + 1
	p= b
	p= r.name
mixin paramDefault({ a, b = (a = 0) => a, ...r })
	- a = a + 1
	p= b
	p= r.name
mixin computedKey({ ["x"]: { a, b } })
	- a = a + 1
	p= b
mixin guard(label)
	- if (!label) label = "x"
	p= label
mixin swap(a, b)
	- [a, b] = [b, a]
	p= a
mixin partial(a, b = 2, options)
	- options = options || {}
	p= a
	p= b
	p= options.label
mixin chained(a, b = a, c)
	- a = a + 1
	p= b
	p= c
mixin keep(label)
	p= label
mixin list(items)
	each v in items
		p= v
mixin table(rows)
	each v, k in rows
		p #{k}=#{v}
`,
	// What a `pre` calls or includes: a mixin, the block of a call, a file, a file of
	// mixins that also writes markup, and a mixin that calls another one in its own `pre`.
	'__assets/htdocs/pre.pug': `include /mixin/p.pug
include /component/c-both.pug
html
	body
		pre
			+sample
		pre
			+wrap
				| w1
				|   w2
		pre
			include /component/c-text.pug
		pre
			include /component/c-both.pug
		pre
			include /component/c-extends.pug
		+sample
		+holder
`,
	'__assets/_libs/layout/base.pug': `html
	body
		block content
`,
	'__assets/htdocs/pre-child.pug': `extends /layout/base.pug
mixin local
	| l1
	|   l2
block content
	pre
		+local
`,
	'__assets/_libs/mixin/p.pug': `mixin sample
	| line1
	|   indented
	| line3
mixin wrap
	block
mixin holder
	pre
		+sample
`,
	'__assets/_libs/component/c-text.pug': `| s1
|   s2
`,
	'__assets/_libs/component/c-both.pug': `mixin tag
	| t1
	|   t2
| b1
|   b2
`,
	'__assets/_libs/component/c-extends.pug': `extends /layout/base.pug
mixin xm
	| m1
	|   m2
block content
	| x1
	|   x2
	+xm
`,
	'__assets/_libs/data/frag.html': '<hr>\n',
	'package.json': '{ "name": "fixture", "private": true }\n',
};

// CI builds first, so there a missing build fails the tests instead of skipping them.
describe.skipIf(!available && !process.env.CI)(
	'pug-to-tsx.mjs on a small project',
	() => {
		let root: string;
		let out: string;
		let stdout: string;
		const read = (file: string) => readFileSync(path.join(out, file), 'utf8');

		beforeAll(() => {
			root = mkdtempSync(path.join(tmpdir(), 'pug-to-tsx-'));
			const project = path.join(root, 'project');
			out = path.join(root, 'out');
			for (const [file, text] of Object.entries(FILES)) {
				mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
				writeFileSync(path.join(project, file), text);
			}
			// The converter finds the Pug packages from the project.
			symlinkSync(path.join(repo, 'node_modules'), path.join(project, 'node_modules'));
			stdout = execFileSync(
				process.execPath,
				[path.join(repo, 'scripts', 'pug-to-tsx.mjs'), project, out],
				{ encoding: 'utf8', stdio: 'pipe' },
			);
		}, 60_000);

		afterAll(() => {
			rmSync(root, { recursive: true, force: true });
		});

		test('spells the attributes as React does, and as the types ask for', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('<time dateTime="2026-01-02">');
			expect(page).toContain('<td colSpan={2} ');
			expect(page).toContain('<meta charSet="UTF-8" />');
		});

		test('writes a string of digits as a number where the types take a number', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('tabIndex={-1}');
			expect(page).toContain('<table border={0}>');
			expect(page).toContain('<input maxLength={255} size={10} ');
		});

		test('keeps an event handler in its place, outside of the types', () => {
			expect(read('__assets/htdocs/index.tsx')).toContain(
				'<button type="button" {...({ "onclick": "return false;" } as any)} tabIndex={-1}>',
			);
		});

		test('gives the text of a style, and a value that the types lack, a cast', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('style={("color: red") as any}');
			expect(page).toContain('hidden={"until-found" as any}');
		});

		test('writes the false and the null of a branch as undefined', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('target={lang === "en" ? "_blank" : undefined}');
			expect(page).toContain('rel={lang === "en" ? "noopener" : undefined}');
			// A boolean prop: its null is changed as well.
			expect(page).toContain('disabled={lang === "en" ? true : undefined}');
		});

		test('writes a true of data-*, aria-* and draggable as an empty attribute, and a false as none', () => {
			const page = read('__assets/htdocs/index.tsx');
			const toEmpty = (name: string, value: string) =>
				`${name}={((v: any) => (v === true ? "" : v === false ? undefined : v))(${value})}`;
			expect(page).toContain(toEmpty('data-x', 'true'));
			expect(page).toContain(toEmpty('data-y', 'false'));
			expect(page).toContain(toEmpty('aria-hidden', 'true'));
			expect(page).toContain(toEmpty('aria-pressed', 'false'));
			expect(page).toContain(toEmpty('data-z', 'on ? true : undefined'));
			expect(page).toContain(toEmpty('data-w', 'off ? true : undefined'));
			expect(page).toContain(toEmpty('data-n', '0'));
			expect(page).toContain(toEmpty('draggable', 'true'));
			expect(page).toContain(toEmpty('spellCheck', 'false'));
			expect(page).toContain(toEmpty('contentEditable', 'on'));
		});

		test('keeps the true of a boolean prop, which React writes as an empty attribute', () => {
			expect(read('__assets/htdocs/index.tsx')).toContain('hidden={on}');
		});

		test('leaves the value prop, which takes any text, as it is', () => {
			expect(read('__assets/htdocs/index.tsx')).toContain('<input value={lang} />');
		});

		test('warns of each attribute name that the runtime does not write', () => {
			const note =
				'is not written by the runtime (as React does not): write the element with html() or html.inject';
			expect(stdout).toContain(
				`warning: __assets/htdocs/index.pug: the attribute "⚠️" of <link> ${note}`,
			);
			expect(stdout).toContain(
				`warning: __assets/htdocs/index.pug: the attribute "@click" of <div> ${note}`,
			);
			expect(stdout).toContain(
				`warning: __assets/htdocs/index.pug: the attribute "$foo" of <div> ${note}`,
			);
		});

		test('does not warn of a name that the runtime writes', () => {
			expect(stdout).not.toContain('":foo"');
			expect(stdout).not.toContain('"日本語"');
		});

		test('keeps the attribute with a name that JSX cannot write in a spread, as it was', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('{...({ "⚠️": "note" } as any)}');
			expect(page).toContain(
				'<div {...({ "@click": "go", ":foo": "x", "日本語": "y", "$foo": "z" } as any)}>',
			);
		});

		test('keeps the line breaks of a script and a style block as they are written', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('__html: "{\\n  \\"a\\": 1\\n}"');
			expect(page).toContain('__html: "var a = 1;\\n\\nvar b = 2;"');
			expect(page).toContain('__html: ".a { color: red; }\\n.b { color: blue; }"');
			// The lines of the form with pipes are joined by one line break.
			expect(page).toContain('__html: "var p = 1;\\nvar q = 2;"');
		});

		test('keeps the line breaks and the indentation of a pre and a textarea as strings', () => {
			const page = read('__assets/htdocs/index.tsx');
			const lines = (s: string) => s.split('\n').map((l) => l.trim());
			const block = (open: RegExp, close: string) => {
				const start = page.search(open);
				return lines(page.slice(start, page.indexOf(close, start) + close.length));
			};
			// `pre.`: the common indentation is dropped, the relative one stays, and each
			// line break is a text node of its own.
			expect(block(/<pre>\s*\{"line1"\}/, '</pre>')).toEqual([
				'<pre>',
				'{"line1"}',
				'{"\\n"}',
				'{"  indented"}',
				'{"\\n"}',
				'{"line3"}',
				'</pre>',
			]);
			// The lines of the form with pipes.
			expect(block(/<pre>\s*\{"a"\}/, '</pre>')).toEqual([
				'<pre>',
				'{"a"}',
				'{"\\n"}',
				'{"b"}',
				'</pre>',
			]);
			// Behavior change: the lines of a textarea are one string, as the runtime takes one child
			expect(block(/<textarea>/, '</textarea>')).toEqual([
				'<textarea>{html("x\\n  y")}</textarea>',
			]);
			// expect(block(/<textarea>/, '</textarea>')).toEqual([ // previous
			// 	'<textarea>', // previous
			// 	'{"x"}', // previous
			// 	'{"\\n"}', // previous
			// 	'{"  y"}', // previous
			// 	'</textarea>', // previous
			// ]); // previous
			// A tag inside of a pre is still inside of it.
			expect(block(/<code>/, '</code>')).toEqual([
				'<code>',
				'{"c1"}',
				'{"\\n"}',
				'{"  c2"}',
				'</code>',
			]);
			// An entity is passed on as it is: a string would show the `&`.
			expect(page).toContain('{html("&lt;b&gt; a")}');
		});

		test('keeps the line breaks of what a pre calls or includes, with a component for it', () => {
			const page = read('__assets/htdocs/pre.tsx');
			const mixins = read('__assets/_libs/mixin/p.tsx');
			const lines = (s: string) => s.split('\n').map((l) => l.trim());
			const component = (source: string, name: string) => {
				const start = source.indexOf(`function ${name}(`);
				return lines(source.slice(start, source.indexOf('\n}', start) + 2));
			};
			// A mixin called in a pre is the component that writes its text as strings, and
			// the same call outside of one is still the plain component.
			expect(page).toContain('<SamplePre {...props} />');
			expect(page).toContain('<Sample {...props} />');
			expect(component(mixins, 'SamplePre').slice(2, 9)).toEqual([
				'<>',
				'{"line1"}',
				'{"\\n"}',
				'{"  indented"}',
				'{"\\n"}',
				'{"line3"}',
				'</>',
			]);
			expect(component(mixins, 'Sample')).toContain("{' '}");
			// The block of a call was already inside of the pre.
			expect(page).toContain('<WrapPre {...props}>');
			// A mixin that calls another in its own pre.
			expect(component(mixins, 'Holder')).toContain('<SamplePre {...props} />');
			// An include is a component of its own file, named in the import.
			expect(page).toContain('<CTextPre {...props} />');
			expect(read('__assets/_libs/component/c-text.tsx')).toContain(
				'export function CTextPre(',
			);
			expect(
				component(read('__assets/_libs/component/c-text.tsx'), 'CTextPre'),
			).toContain('{"  s2"}');
			// A file of mixins that also writes markup: the body and the mixins.
			expect(page).toContain('<CBothBodyPre {...props} />');
			const both = read('__assets/_libs/component/c-both.tsx');
			expect(component(both, 'CBothBodyPre')).toContain('{"  b2"}');
			// A mixin that a page writes itself, in the module of the page.
			const child = read('__assets/htdocs/pre-child.tsx');
			expect(child).toContain('<LocalPre {...props} />');
			expect(component(child, 'LocalPre')).toContain('{"  l2"}');
			// A file that extends a layout: the slots of the component for a pre are strings.
			expect(page).toContain('<CExtendsPre {...props} />');
			const extending = read('__assets/_libs/component/c-extends.tsx');
			expect(component(extending, 'CExtendsPre')).toContain('{"  x2"}');
			expect(component(extending, 'CExtends')).not.toContain('{"  x2"}');
			// A mixin of that file called in the slots of the component for a pre.
			expect(component(extending, 'CExtendsPre')).toContain('<XmPre {...props} />');
			expect(component(extending, 'XmPre')).toContain('{"  m2"}');
			expect(component(extending, 'CExtends')).toContain('<Xm {...props} />');
			// What no pre calls has no component for it.
			expect(both).not.toContain('function TagPre(');
		});

		test('writes a > of the text as an entity', () => {
			expect(read('__assets/htdocs/index.tsx')).toContain('tbody &gt; tr');
		});

		test('types the functions and the constants of the Pug code, and not a string', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('const sources: Record<string, any> = { a: 1 }');
			expect(page).toContain('items.map((x: any) => x)');
			expect(page).toContain('{"x => y"}');
		});

		test('leaves out the key of an each that the body does not read, and marks an unused value', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('_eachOf(items).map(([item]: any) => (');
			expect(page).not.toContain('index: any');
			expect(page).toContain('_eachOf(items).map(([_item]: any) => (');
		});

		test('loops over an object by its keys and over an array by its indexes, as Pug does', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('_eachOf({ a: "item", b: "label" }).map(([v, k]: any) => (');
			expect(page).toContain('_eachOf(["x", "y"]).map(([v, i]: any) => (');
			// The `else` shows when there is nothing to loop over, for an object too, and what
			// is looped over is read once.
			expect(page).toContain('const _entries = _eachOf(sources);');
			expect(page).toContain('return _entries.length ? _entries.map(([v]: any) => (');
			// The helper is written once for the file, and the output needs nothing of kamado for it.
			expect(page.match(/function _eachOf\(/g)).toHaveLength(1);
		});

		test('writes the helper of each once in a file of mixins that loop in more than one', () => {
			const mixins = read('__assets/_libs/mixin/r.tsx');
			expect(mixins.match(/function _eachOf\(/g)).toHaveLength(1);
			expect(mixins).toContain('_eachOf(items).map(([v]: any) => (');
			expect(mixins).toContain('_eachOf(rows).map(([v, k]: any) => (');
		});

		test('does not write the helper of each in a file that has no each', () => {
			expect(read('__assets/_libs/mixin/m.tsx')).not.toContain('_eachOf');
		});

		test('gives the pairs of what each loops over in the order and the form Pug has', () => {
			const page = read('__assets/htdocs/index.tsx');
			const source = /function _eachOf[\s\S]*?\n\}\n/.exec(page)?.[0] ?? '';
			// The cut ends with the function, not before it.
			expect(source).toContain('return entries;\n}\n');
			// oxlint-disable-next-line typescript/no-implied-eval -- the transpiled helper that the generated page contains is evaluated to run it
			const eachOf = new Function(
				`${ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}\nreturn _eachOf;`,
			)() as (value: unknown) => unknown[];
			expect(eachOf(['x', 'y'])).toEqual([
				['x', 0],
				['y', 1],
			]);
			expect(eachOf({ a: 'item', b: 'label' })).toEqual([
				['item', 'a'],
				['label', 'b'],
			]);
			expect(eachOf('ab')).toEqual([
				['a', 0],
				['b', 1],
			]);
			// By index up to `length`, as Pug does, not by the code points of an iterator.
			expect(eachOf('\u{1F600}a')).toEqual([
				['\uD83D', 0],
				['\uDE00', 1],
				['a', 2],
			]);
			expect(eachOf([])).toEqual([]);
			expect(eachOf({})).toEqual([]);
		});

		test('imports only the mixins that the page calls', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain("import { A, Card } from '../_libs/mixin/m.tsx';");
			expect(page).not.toMatch(/import \{[^}]*\bB\b/);
		});

		test('does not pass a local that the object of a mixin call sets itself', () => {
			const call = read('__assets/htdocs/index.tsx')
				.split('\n')
				.find((line) => line.includes('<Card '));
			expect(call).toContain('{...({ lang })}');
			expect(call).not.toContain('lang={lang}');
		});

		test('writes a mixin argument that the body assigns to with let, and the others with const', () => {
			const mixins = read('__assets/_libs/mixin/r.tsx');
			expect(mixins).toContain('let { options, size = 1 } = props as any;');
			expect(mixins).toContain('let { label = "a" } = props as any;');
			// An assignment inside an `if`, and a destructuring one, count as well.
			expect(mixins).toContain('let { a, b } = props as any;');
			expect(mixins).toContain('let { label } = props as any;');
			expect(mixins).toContain('const { label } = props as any;');
			expect(mixins).not.toContain('const { options');
		});

		test('declares with let only the mixin arguments that the body assigns to', () => {
			const mixins = read('__assets/_libs/mixin/r.tsx');
			expect(mixins).toContain(
				'\tconst { a, b = 2 } = props as any;\n\tlet { options } = props as any;\n',
			);
			// A default reads the names before it: the declarations keep the order of the arguments.
			expect(mixins).toContain(
				'\tlet { a } = props as any;\n\tconst { b = a, c } = props as any;\n',
			);
		});

		test('declares with let only the names of an object pattern that the body assigns to', () => {
			const mixins = read('__assets/_libs/mixin/r.tsx');
			expect(mixins).toContain(
				'\tlet { label = "a" } = props as any;\n\tconst { size } = props as any;\n',
			);
			// A nested pattern is cut down to the name, and the order of the arguments stays
			// (the neighbours of the same keyword share a declaration).
			expect(mixins).toContain(
				'\tconst { first } = props as any;\n\tlet { head: { title } } = props as any;\n\tconst { head: { sub = 1 }, tail, last = first } = props as any;\n',
			);
			// A rest takes what the others leave: the pattern stays whole, and a name that
			// needs the other keyword is renamed there and declared after it.
			expect(mixins).toContain(
				'\tconst { id: _id, ...rest } = props as any;\n\tlet id = _id;\n',
			);
			expect(mixins).toContain(
				'\tconst { a, b = 1, ..._others } = props as any;\n\tlet others = _others;\n',
			);
			// A default that reads a renamed name reads the new name: the body has not run yet.
			expect(mixins).toContain(
				'\tconst { a: _a, b = _a, ...others } = props as any;\n\tlet a = _a;\n',
			);
			// The new name is not one that the pattern has already.
			expect(mixins).toContain(
				'\tconst { id: _id_, _id, ...others } = props as any;\n\tlet id = _id_;\n',
			);
			// A shorthand property in a default is renamed with its key kept.
			expect(mixins).toContain(
				'\tconst { a: _a, b = { a: _a }, ...r } = props as any;\n\tlet a = _a;\n',
			);
			expect(mixins).toContain(
				'\tconst { a: _a, b = () => _a, ...r } = props as any;\n\tlet a = _a;\n',
			);
			// A function in a default may declare the name again, with a block or a parameter:
			// nothing is renamed then.
			expect(mixins).toContain(
				'\tlet { a, b = () => { const a = 1; return a }, ...r } = props as any;\n',
			);
			expect(mixins).toContain('\tlet { a, b = (a = 0) => a, ...r } = props as any;\n');
			// A computed key is one piece, as it would run again for each piece.
			expect(mixins).toContain(
				'\tconst { ["x"]: { a: _a, b } } = props as any;\n\tlet a = _a;\n',
			);
			// Nested, with a rest, or with a default: the same.
			expect(mixins).toContain(
				'\tconst { head: { title: _title, sub }, ...others } = props as any;\n\tlet title = _title;\n',
			);
			expect(mixins).toContain(
				'\tconst { head: { title: _title, sub } = {} } = props as any;\n\tlet title = _title;\n\tconst { tail } = props as any;\n',
			);
		});

		test('declares the variables that the page gets from its props with const unless it assigns to them', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toMatch(/\n\tconst \{ [^}]*\bitems\b[^}]* \} = _vars;\n/);
			expect(page).not.toContain('let {');
		});

		test('does not cast the variables of the props, which are an any already', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('const _vars = { ...(props as any).meta, ...props };');
		});

		test('writes a condition that is a boolean with no double negation, and any other with one', () => {
			const page = read('__assets/htdocs/index.tsx');
			expect(page).toContain('{!off && (');
			expect(page).toContain('{(lang === "en" || lang === "ja") && (');
			expect(page).toContain('{!!(items) && (');
			expect(page).not.toContain('!!(!');
		});

		test('imports PageProps from kamado/jsx with the other imports in import-x/order', () => {
			const page = read('__assets/htdocs/index.tsx');
			const htmlImport = page.indexOf("import { html } from 'kamado/jsx';");
			const typeImport = page.indexOf("import type { PageProps } from 'kamado/jsx';");
			const relative = page.indexOf(
				"import CStatic from '../_libs/component/c-static.tsx';",
			);
			expect(htmlImport).toBeGreaterThanOrEqual(0);
			expect(typeImport).toBeGreaterThan(htmlImport);
			expect(relative).toBeGreaterThan(typeImport);
			expect(page.slice(htmlImport, relative).trimEnd()).toBe(
				[
					"import { html } from 'kamado/jsx';",
					"import type { PageProps } from 'kamado/jsx';",
				].join('\n'),
			);
			expect(page).toMatch(/props: PageProps & Record<string, any>/);
		});

		test('writes a constant at the top of a file of mixins at the top of the module', () => {
			const mixins = read('__assets/_libs/mixin/k.tsx');
			expect(mixins).toMatch(/\nconst X\b[^\n]*= \{ a: "item", b: "label" \};?\n/);
			expect(mixins.indexOf('const X')).toBeLessThan(
				mixins.indexOf('export function Lookup'),
			);
			// The mixin reads it as it is, and does not ask the props for it.
			expect(mixins).not.toContain('{ X }');
			// A constant that reads another, and a function, are written as well.
			expect(mixins).toMatch(/\nconst PAIR\b[^\n]*= \[X\.a, X\.b\];?\n/);
			expect(mixins).toContain('function pick(');
		});

		test('leaves out a constant at the top of a file of mixins that no mixin reads', () => {
			expect(read('__assets/_libs/mixin/k.tsx')).not.toContain('UNUSED');
		});

		test('warns of the top code of a file of mixins that reads what only a page gives', () => {
			expect(stdout).toContain(
				'warning: __assets/_libs/mixin/k.pug: the code at the top of a file of mixins reads fromPage, which only a page gives: it is not written; write it by hand',
			);
			// `block` and `locals` are reads of the props, which a module has none of.
			expect(stdout).toContain(
				'warning: __assets/_libs/mixin/k.pug: the code at the top of a file of mixins reads props, which only a page gives: it is not written; write it by hand',
			);
		});

		test('names the parameter that a component does not read with an underscore', () => {
			expect(read('__assets/_libs/component/c-static.tsx')).toContain(
				'function CStatic(_props: ',
			);
			const mixins = read('__assets/_libs/mixin/m.tsx');
			expect(mixins).toContain('function A(_props: ');
			expect(mixins).toContain('function Card(props: ');
		});

		test('writes the declarations of what the types of React lack', () => {
			const declarations = read('__assets/kamado-jsx.d.ts');
			expect(declarations).toContain('commandfor?: string | undefined;');
			expect(declarations).not.toContain('static?: boolean | undefined;');
		});

		test('passes the type check of the strictest configuration', () => {
			writeFileSync(
				path.join(out, 'tsconfig.json'),
				JSON.stringify({
					extends: path.join(
						repo,
						'node_modules',
						'@d-zero',
						'tsconfig',
						'tsconfig.json',
					),
					compilerOptions: {
						noEmit: true,
						jsx: 'preserve',
						allowImportingTsExtensions: true,
						typeRoots: [path.join(repo, 'node_modules', '@types')],
						types: ['react'],
						paths: {
							react: [path.join(repo, 'node_modules', '@types', 'react')],
							'kamado/jsx': [path.join(dist, 'index.d.ts')],
						},
					},
					include: ['__assets/**/*.tsx', '__assets/**/*.d.ts'],
				}),
			);
			let output = '';
			try {
				execFileSync(
					process.execPath,
					[path.join(repo, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', out],
					{ encoding: 'utf8', stdio: 'pipe' },
				);
			} catch (error) {
				output = String((error as { stdout?: string }).stdout);
			}
			expect(output).toBe('');
		}, 120_000);

		test('fails the run when the component for a pre would take the name of a mixin', () => {
			const project = path.join(root, 'pre-collision');
			const files: Record<string, string> = {
				'__assets/htdocs/index.pug': 'include /mixin/q.pug\n+box\n',
				'__assets/_libs/mixin/q.pug': `mixin foo
	| a
mixin foo-pre
	| b
mixin box
	pre
		+foo
`,
				'package.json': '{}',
			};
			for (const [file, text] of Object.entries(files)) {
				mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
				writeFileSync(path.join(project, file), text);
			}
			symlinkSync(path.join(repo, 'node_modules'), path.join(project, 'node_modules'));
			let status = 0;
			let stdout = '';
			try {
				execFileSync(
					process.execPath,
					[
						path.join(repo, 'scripts', 'pug-to-tsx.mjs'),
						project,
						path.join(root, 'pre-collision-out'),
					],
					{ encoding: 'utf8', stdio: 'pipe' },
				);
			} catch (error) {
				status = (error as { status: number }).status;
				stdout = String((error as { stdout?: string }).stdout);
			}
			expect(status).toBe(1);
			expect(stdout).toContain(
				'not converted: __assets/_libs/mixin/q.pug: the mixin foo is called in a pre, and FooPre is a mixin of the file already: write it by hand',
			);
		}, 60_000);

		test('fails the run when the component of an extending file for a pre would take the name of a mixin', () => {
			const project = path.join(root, 'pre-extends-collision');
			const files: Record<string, string> = {
				'__assets/htdocs/index.pug':
					'html\n\tbody\n\t\tpre\n\t\t\tinclude /component/thing.pug\n',
				'__assets/_libs/layout/base.pug': 'block content\n',
				'__assets/_libs/component/thing.pug': `extends /layout/base.pug
mixin thing-pre
	| a
block content
	| b
`,
				'package.json': '{}',
			};
			for (const [file, text] of Object.entries(files)) {
				mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
				writeFileSync(path.join(project, file), text);
			}
			symlinkSync(path.join(repo, 'node_modules'), path.join(project, 'node_modules'));
			let status = 0;
			let stdout = '';
			try {
				execFileSync(
					process.execPath,
					[
						path.join(repo, 'scripts', 'pug-to-tsx.mjs'),
						project,
						path.join(root, 'pre-extends-collision-out'),
					],
					{ encoding: 'utf8', stdio: 'pipe' },
				);
			} catch (error) {
				status = (error as { status: number }).status;
				stdout = String((error as { stdout?: string }).stdout);
			}
			expect(status).toBe(1);
			expect(stdout).toContain(
				'not converted: __assets/_libs/component/thing.pug: the file is included in a pre, and ThingPre is a mixin of the file already: write it by hand',
			);
		}, 60_000);

		test('does not write a file that imports one which a second conversion did not', () => {
			const { status, said } = failedRun('pre-importer', {
				'__assets/htdocs/index.pug': 'html\n\tbody\n\t\tinclude /component/outer.pug\n',
				'__assets/htdocs/caller.pug':
					'include /mixin/q.pug\nhtml\n\tbody\n\t\tpre\n\t\t\t+foo\n',
				'__assets/_libs/component/outer.pug': 'include /mixin/q.pug\ndiv\n\t+foo\n',
				'__assets/_libs/mixin/q.pug': 'mixin foo\n\ti a\nmixin foo-pre\n\tb b\n',
			});
			expect(status).toBe(1);
			// The one that imports it, and the one that imports that one.
			for (const file of ['_libs/component/outer', 'htdocs/index', 'htdocs/caller']) {
				expect(said).toContain(`not converted: __assets/${file}.pug: the mixin foo`);
				expect(existsSync(path.join(root, `pre-importer-out/__assets/${file}.tsx`))).toBe(
					false,
				);
			}
		}, 60_000);

		test('does not write a file for an include from outside of the output', () => {
			const { status, said } = failedRun('outside/project', {
				'__assets/htdocs/index.pug': 'html\n\tbody\n\t\tinclude ../../../away.pug\n',
				'../away.pug': 'p away\n',
			});
			expect(status).toBe(1);
			expect(said).toContain('is converted to a file outside of the output');
			expect(existsSync(path.join(root, 'outside', 'away.tsx'))).toBe(false);
		}, 60_000);

		test('stops with a reason on the acorn 7 that Pug pulls in', () => {
			const project = path.join(root, 'old-acorn');
			mkdirSync(path.join(project, 'node_modules'), { recursive: true });
			writeFileSync(path.join(project, 'package.json'), '{}');
			symlinkSync(
				path.join(repo, 'node_modules', 'is-expression', 'node_modules', 'acorn'),
				path.join(project, 'node_modules', 'acorn'),
			);
			let stderr = '';
			try {
				execFileSync(
					process.execPath,
					[
						path.join(repo, 'scripts', 'pug-to-tsx.mjs'),
						project,
						path.join(root, 'old-out'),
					],
					{ encoding: 'utf8', stdio: 'pipe' },
				);
			} catch (error) {
				stderr = String((error as { stderr?: string }).stderr);
			}
			expect(stderr).toBe(
				`acorn 7.4.1 is too old: the converter needs acorn 8 or later in ${project} (add it to its devDependencies)\n`,
			);
		});

		// A project of its own, converted as a real one is: the files, the output and what
		// the converter said.
		const convertProject = (
			name: string,
			files: Record<string, string>,
			flags: string[] = [],
		) => {
			const project = path.join(root, name);
			const output = path.join(root, `${name}-out`);
			for (const [file, text] of Object.entries({
				'package.json': '{ "name": "fixture", "private": true }\n',
				...files,
			})) {
				mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
				writeFileSync(path.join(project, file), text);
			}
			symlinkSync(path.join(repo, 'node_modules'), path.join(project, 'node_modules'));
			const said = execFileSync(
				process.execPath,
				[path.join(repo, 'scripts', 'pug-to-tsx.mjs'), project, output, ...flags],
				{ encoding: 'utf8', stdio: 'pipe' },
			);
			return { project, output, said };
		};

		// What the type check of the strictest configuration says of an output ('' when it
		// passes).
		const typeErrorsOf = (output: string) => {
			writeFileSync(
				path.join(output, 'tsconfig.json'),
				JSON.stringify({
					extends: path.join(
						repo,
						'node_modules',
						'@d-zero',
						'tsconfig',
						'tsconfig.json',
					),
					compilerOptions: {
						noEmit: true,
						jsx: 'preserve',
						allowImportingTsExtensions: true,
						typeRoots: [path.join(repo, 'node_modules', '@types')],
						types: ['react'],
						paths: {
							react: [path.join(repo, 'node_modules', '@types', 'react')],
							'kamado/jsx': [path.join(dist, 'index.d.ts')],
						},
					},
					include: ['__assets/**/*.tsx', '__assets/**/*.d.ts'],
				}),
			);
			try {
				execFileSync(
					process.execPath,
					[path.join(repo, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', output],
					{ encoding: 'utf8', stdio: 'pipe' },
				);
			} catch (error) {
				return String((error as { stdout?: string }).stdout);
			}
			return '';
		};

		test('keeps the selected of an option, which a page written in order shows where it was written', () => {
			const { output } = convertProject('selected', {
				'__assets/htdocs/index.pug': `- var cond = true
html
	body
		select
			option(selected disabled value="/2026/") y
			option(selected=cond value="a") a
			option(value="b") b
`,
			});
			const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			expect(page).toContain('<option selected disabled value="/2026/">');
			expect(page).toContain('<option selected={cond} value="a">');
			expect(page).not.toContain('defaultValue');
		});

		test('writes a checked that has no value as a bare attribute, as it does a selected (an empty string is not checked)', () => {
			const { output } = convertProject('checked', {
				'__assets/htdocs/index.pug': `html
	body
		input(type="checkbox" checked)
		input(type="checkbox" checked=cond)
		div(checked)
		div(selected)
`,
			});
			const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			expect(page).toContain('<input type="checkbox" checked />');
			expect(page).toContain('<input type="checkbox" checked={cond} />');
			expect(page).not.toContain('<input type="checkbox" checked="" />');
			// React writes them in the code of `input` and `option` only: any other element drops them.
			expect(page).toContain('<div checked=""></div>');
			expect(page).toContain('<div selected=""></div>');
		});

		test('types what it writes for a boolean attribute that Pug writes as its own name, in the strictest configuration', () => {
			const { output } = convertProject('typed-booleans', {
				'__assets/htdocs/index.pug': `html
	body
		button(disabled="disabled") b
		input(type="text" required="required")
		a(href="/a" download="download") a
		select
			option(selected disabled value="/2026/") y
			option(selected="selected" value="a") a
			option(selected=cond value="b") b
		input(type="checkbox" checked)
		input(type="checkbox" checked="checked")
		input(type="checkbox" checked=cond)
`,
			});
			writeFileSync(
				path.join(output, 'tsconfig.json'),
				JSON.stringify({
					extends: path.join(
						repo,
						'node_modules',
						'@d-zero',
						'tsconfig',
						'tsconfig.json',
					),
					compilerOptions: {
						noEmit: true,
						jsx: 'preserve',
						allowImportingTsExtensions: true,
						typeRoots: [path.join(repo, 'node_modules', '@types')],
						types: ['react'],
						paths: {
							react: [path.join(repo, 'node_modules', '@types', 'react')],
							'kamado/jsx': [path.join(dist, 'index.d.ts')],
						},
					},
					include: ['__assets/**/*.tsx', '__assets/**/*.d.ts'],
				}),
			);
			let said = '';
			try {
				execFileSync(
					process.execPath,
					[path.join(repo, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', output],
					{ encoding: 'utf8', stdio: 'pipe' },
				);
			} catch (error) {
				said = String((error as { stdout?: string }).stdout);
			}
			expect(said).toBe('');
			const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			expect(page).toContain('<option selected value="a">');
			expect(page).toContain('<input type="checkbox" checked />');
			expect(page).toContain('<button disabled>');
			expect(page).toContain('<input type="text" required />');
			// `download` takes a string in the types: it stays as it was written.
			expect(page).toContain('download="download"');
		}, 120_000);

		describe('a mixin defined inside a tag, a block or another mixin', () => {
			const files: Record<string, string> = {
				// In a file of mixins, inside the tag of a mixin: it reads a constant of that mixin.
				'__assets/_libs/component/c-head.pug': `mixin c-head(isH1 = false)
	- const label = "site"
	header.c-head
		mixin c-head__logo(isHeading)
			#{isHeading ? "h1" : "div"}.c-head__logo= label
		+c-head__logo(isH1)
		nav
			+c-head__logo(false)
`,
				'__assets/_libs/layouts/base.pug': 'html\n\tbody\n\t\tblock content\n',
				// In a block of a page that extends a layout: it reads a variable of the block.
				'__assets/htdocs/counter.pug': `extends /layouts/base.pug
block content
	- var names = { a: "A", b: "B" }
	mixin card(id)
		p.card= names[id]
	+card("a")
	+card("b")
`,
				// In the body of a page that extends nothing.
				'__assets/htdocs/index.pug': `include /component/c-head.pug
html
	body
		+c-head(true)
		mixin item(text)
			li= text
		ul
			+item("x")
			+item("y")
`,
			};
			let output: string;
			let said: string;
			const page = (file: string) => readFileSync(path.join(output, file), 'utf8');

			beforeAll(() => {
				({ output, said } = convertProject('nested-mixins', files));
			}, 60_000);

			test('converts the files instead of stopping on them', () => {
				expect(said).not.toContain('not converted');
				expect(said).toContain('4 files converted');
			});

			test('writes the mixin as a component of the module that the calls render', () => {
				const head = page('__assets/_libs/component/c-head.tsx');
				expect(head).toContain('function CHeadLogo(props: ');
				// Only the mixin of the file is exported: the inner one is its own.
				expect(head).not.toContain('export function CHeadLogo');
				expect(head).toContain('export function CHead(props: ');
				expect(head).toMatch(/<CHeadLogo \{\.\.\.props\}[^\n]* isHeading=\{isH1\} \/>/);
				expect(head).toMatch(/<CHeadLogo \{\.\.\.props\}[^\n]* isHeading=\{false\} \/>/);
				// What it reads of the mixin around it comes with the call.
				expect(head).toMatch(/<CHeadLogo \{\.\.\.props\} [^\n]*label=\{label\}/);
				const counter = page('__assets/htdocs/counter.tsx');
				expect(counter).toContain('function Card(props: ');
				expect(counter).toMatch(
					/<Card \{\.\.\.props\} [^\n]*names=\{names\}[^\n]* id=\{"a"\} \/>/,
				);
				const index = page('__assets/htdocs/index.tsx');
				expect(index).toContain('function Item(props: ');
				expect(index).toMatch(/<Item \{\.\.\.props\}[^\n]* text=\{"x"\} \/>/);
			});

			test('writes nothing where the mixin is defined', () => {
				const index = page('__assets/htdocs/index.tsx');
				expect(index).not.toContain('mixin');
				// The body has the two calls and nothing else of the mixin.
				expect(index.match(/<Item\b/g)).toHaveLength(2);
				const body = index.slice(index.indexOf('export default function Index'));
				expect(body).not.toMatch(/function Item|\{\}|<li>/);
			});

			test('passes the type check of the strictest configuration', () => {
				expect(typeErrorsOf(output)).toBe('');
			}, 120_000);
		});

		test('leaves out a declaration that nothing reads, and warns of one whose code may do something', () => {
			const { output, said } = convertProject('unused-declarations', {
				'__assets/htdocs/index.pug': `- const unused = site.host + page.url
- const used = "a"
- const onlyByUnused = 1
- const alsoUnused = onlyByUnused + 1
- function helper() { return 1 }
- const tracked = track()
- const url = site.host + page.url
- const id = page.slug
- const t = title
html
	head
		meta(property="og:url" content=site.host + page.url)
		meta(name="title")
	body
		p= used
		a(href="?id=" + id + "&x=1") a
`,
			});
			const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			expect(page).toContain('const used = "a"');
			expect(page).not.toContain('unused');
			expect(page).not.toContain('onlyByUnused');
			expect(page).not.toContain('alsoUnused');
			expect(page).not.toContain('helper');
			// The name in the value of an attribute is not a read of it.
			expect(page).not.toContain('const url');
			// A read between two strings is a read.
			expect(page).toContain('const id = page.slug');
			// What only a declaration left out read is not taken from the props.
			expect(page).not.toContain('const t ');
			expect(page).not.toMatch(/\{[^}]*\btitle\b[^}]*\} = /);
			// A call may do something: the declaration stays, and the run says so.
			expect(page).toContain('const tracked = track()');
			expect(said).toContain(
				'warning: __assets/htdocs/index.pug: nothing reads tracked, and its code may do something, so it is written: write it by hand',
			);
		});

		describe('a file that is not Pug, included by a template', () => {
			const files: Record<string, string> = {
				'__assets/_libs/component/frag.html': '<div class="frag">a</div>\n',
				'__assets/_libs/data/note.html': '<p>note</p>\n',
				'__assets/outside.html': '<p>outside</p>\n',
				'__assets/htdocs/index.pug': `html
	body
		include /component/frag.html
		include ../_libs/component/frag.html
		include /data/note.html
		include ../outside.html
`,
			};
			const convertWith = (name: string, flags: string[]) => {
				const { output, said } = convertProject(name, files, flags);
				const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
				return { said, page };
			};

			test('copies the text in and says that a later edit of the file does not reach the output', () => {
				// Behavior change: a copy is made only of what --copy names
				// const { said, page } = convertWith('raw-copied', []); // previous
				const { said, page } = convertWith('raw-copied', [
					'--copy=__assets/_libs/component',
					'--copy=__assets/outside.html',
				]);
				expect(page).toContain(
					`{html(${JSON.stringify('<div class="frag">a</div>\n')})}`,
				);
				expect(page).toContain(`{html(${JSON.stringify('<p>outside</p>\n')})}`);
				expect(said).toContain(
					'warning: __assets/htdocs/index.pug: the text of __assets/_libs/component/frag.html is copied in, and a later edit of it does not reach the output (--include-comment=<root> writes an @include of the includeComment preset instead)',
				);
				expect(said).toContain(
					'warning: __assets/htdocs/index.pug: the text of __assets/outside.html is copied in, and a later edit of it does not reach the output (--include-comment=<root> writes an @include of the includeComment preset instead)',
				);
				// One of the data directory is a value of the data, which a build reads each time.
				expect(page).toContain('{html((props.data as any)["note"])}');
				expect(said).not.toContain('data/note.html is copied');
			});

			test('writes an @include of the includeComment preset for a file under the root that the option names', () => {
				// Behavior change: a file outside of the root is copied only when --copy names it
				// const { said, page } = convertWith('raw-comment', ['--include-comment=__assets/_libs']); // previous
				const { said, page } = convertWith('raw-comment', [
					'--include-comment=__assets/_libs',
					'--copy=__assets/outside.html',
				]);
				// The path is from the root, as the preset reads a path that starts with `/`.
				expect(
					page.match(/\{html\("<!-- @include\(\/component\/frag\.html\) -->"\)\}/g),
				).toHaveLength(2);
				expect(page).not.toContain('class=\\"frag\\"');
				expect(said).not.toContain('frag.html is copied');
				// A file outside of the root is copied in, with a warning.
				expect(page).toContain(`{html(${JSON.stringify('<p>outside</p>\n')})}`);
				expect(said).toContain(
					'warning: __assets/htdocs/index.pug: the text of __assets/outside.html is copied in, and a later edit of it does not reach the output (it is not under the root of --include-comment)',
				);
				expect(page).toContain('{html((props.data as any)["note"])}');
			});

			test('writes the @include when the project is named by a relative path', () => {
				// Behavior change: a copy is made only of what --copy names
				// convertProject('raw-relative', files); // previous
				convertProject('raw-relative', files, ['--copy=__assets']);
				const said = execFileSync(
					process.execPath,
					[
						path.join(repo, 'scripts', 'pug-to-tsx.mjs'),
						'raw-relative',
						'raw-relative-from-cwd',
						'--include-comment=__assets/_libs',
						// Behavior change: a file outside of the root is copied only when --copy names it
						'--copy=__assets/outside.html',
					],
					{ cwd: root, encoding: 'utf8', stdio: 'pipe' },
				);
				const page = readFileSync(
					path.join(root, 'raw-relative-from-cwd', '__assets/htdocs/index.tsx'),
					'utf8',
				);
				expect(
					page.match(/\{html\("<!-- @include\(\/component\/frag\.html\) -->"\)\}/g),
				).toHaveLength(2);
				expect(said).not.toContain('frag.html is copied');
			});
		});

		// A run of the converter that is expected to fail: its exit status and what it said.
		const failedRun = (
			name: string,
			files: Record<string, string>,
			flags: string[] = [],
		) => {
			let said = '';
			try {
				({ said } = convertProject(name, files, flags));
			} catch (error) {
				const { status, stdout, stderr } = error as {
					status: number;
					stdout?: string;
					stderr?: string;
				};
				return { status, said: `${stdout ?? ''}${stderr ?? ''}` };
			}
			return { status: 0, said };
		};

		test('fails the run when a mixin defined inside a tag writes a variable of the scope around it', () => {
			const { status, said } = failedRun('nested-mixin-write', {
				'__assets/htdocs/index.pug': `- var n = 0
html
	body
		mixin item
			- n++
			li= n
		ul
			+item
			+item
`,
			});
			expect(status).toBe(1);
			expect(said).toContain(
				'not converted: __assets/htdocs/index.pug: the mixin item assigns to n, which it does not declare (Pug writes it outside of the mixin): write it by hand',
			);
		}, 60_000);

		test('fails the run when a mixin defined inside a tag assigns a name that nothing declares', () => {
			const { status, said } = failedRun('nested-mixin-undeclared', {
				'__assets/htdocs/index.pug': `html
	body
		mixin item
			- fresh = 1
			li= fresh
		ul
			+item
`,
			});
			expect(status).toBe(1);
			expect(said).toContain(
				'not converted: __assets/htdocs/index.pug: the mixin item assigns to fresh, which it does not declare (Pug writes it outside of the mixin): write it by hand',
			);
		}, 60_000);

		test('converts a mixin defined inside a tag that assigns the variable of its own loop', () => {
			const { output, said } = convertProject('nested-mixin-own-loop', {
				'__assets/htdocs/index.pug': `html
	body
		mixin item(list)
			each v in list
				- v = v + 1
				li= v
		ul
			+item([1, 2])
`,
			});
			expect(said).not.toContain('not converted');
			expect(
				readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8'),
			).toContain('function Item(');
		}, 60_000);

		test('fails the run when a loop around the call of a mixin defined inside a tag hides a name it reads', () => {
			const { status, said } = failedRun('nested-mixin-hidden', {
				'__assets/htdocs/index.pug': `- var item = "outer"
html
	body
		mixin show
			p= item
		each item in ["a", "b"]
			+show
`,
			});
			expect(status).toBe(1);
			expect(said).toContain(
				'not converted: __assets/htdocs/index.pug: the mixin show reads item, which a loop around a call of it declares too (Pug reads the one where the mixin is defined): write it by hand',
			);
		}, 60_000);

		test('fails the run when a mixin defined inside a tag takes the name of a component of the file', () => {
			const { status, said } = failedRun('nested-mixin-page-name', {
				'__assets/htdocs/index.pug': `html
	body
		mixin index
			p x
		+index
`,
			});
			expect(status).toBe(1);
			expect(said).toContain(
				'not converted: __assets/htdocs/index.pug: the mixin index takes the name of a component of the file (Index): write it by hand',
			);
		}, 60_000);

		test('fails the run when a mixin defined inside a tag takes the name of a mixin of a file it includes', () => {
			const { status, said } = failedRun('nested-mixin-imported-twin', {
				'__assets/_libs/component/c-head.pug': 'mixin c-head\n\tp head\n',
				'__assets/htdocs/index.pug': `include /component/c-head.pug
html
	body
		mixin c-head
			p own
		+c-head
`,
			});
			expect(status).toBe(1);
			expect(said).toContain(
				'not converted: __assets/htdocs/index.pug: the mixin c-head is defined in the file, and a file it includes has one of the same name: write it by hand',
			);
		}, 60_000);

		test('leaves out a mixin defined inside a tag that nothing calls, and passes the type check', () => {
			const { output } = convertProject('nested-mixin-uncalled', {
				'__assets/_libs/component/c-sample.pug': 'mixin c-sample\n\tspan s\n',
				'__assets/htdocs/index.pug': `include /component/c-sample.pug
html
	body
		mixin unused
			p never
		mixin wrap
			pre
				+c-sample
		+wrap
`,
			});
			const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			expect(page).not.toContain('Unused');
			// A mixin of an included file called in a pre inside a mixin of the page.
			expect(page).toContain('function Wrap(');
			expect(page).toContain('<CSamplePre {...props}');
			expect(typeErrorsOf(output)).toBe('');
		}, 120_000);

		test('leaves out a mixin that nothing calls even when the text of the page has its name', () => {
			const { output } = convertProject('nested-mixin-name-in-text', {
				'__assets/htdocs/index.pug': `html
	body
		mixin card
			p c
		p Card
`,
			});
			const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			expect(page).not.toContain('function Card(');
			expect(typeErrorsOf(output)).toBe('');
		}, 120_000);

		test('refuses a flag that takes a value written without "="', () => {
			const { status, said } = failedRun(
				'flag-without-equals',
				{ '__assets/htdocs/index.pug': 'html\n\tbody\n' },
				['--include-comment', '__assets/_libs'],
			);
			expect(status).toBe(1);
			expect(said).toContain(
				'--include-comment takes its value after "=" (--include-comment=<value>)',
			);
		}, 60_000);

		test('takes a root whose name starts with two dots inside of the project', () => {
			const { output, said } = convertProject(
				'include-comment-dots',
				{
					'__assets/..parts/frag.html': '<p>f</p>\n',
					'__assets/htdocs/index.pug': 'html\n\tbody\n\t\tinclude ../..parts/frag.html\n',
				},
				['--include-comment=__assets/..parts'],
			);
			expect(said).not.toContain('copied in');
			expect(
				readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8'),
			).toContain('@include(/frag.html)');
		}, 60_000);

		describe('an include of a file that is not Pug, which would not follow a later edit of it', () => {
			// The project of a site that keeps parts both in the libs and in the output.
			const files: Record<string, string> = {
				'__assets/_libs/inc.html': '<p>from libs</p>\n',
				'htdocs/footer.html': '<footer>from htdocs</footer>\n',
				'__assets/htdocs/index.pug': `html
	body
		include /inc.html
		include ../../htdocs/footer.html
`,
			};
			const pageOf = (output: string) =>
				readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			const refusedRun = (
				name: string,
				project: Record<string, string>,
				flags: string[] = [],
			) => {
				const result = failedRun(name, project, flags);
				expect(result.status).toBe(1);
				// Nothing is written: a part of an output would look like a converted project.
				expect(existsSync(path.join(root, `${name}-out`))).toBe(false);
				return result.said;
			};

			test('fails the run, writes nothing and names every such file', () => {
				const said = refusedRun('refused-no-root', files);
				expect(said).toContain(
					'refused: __assets/htdocs/index.pug: __assets/_libs/inc.html would be copied in as it is today: name a root with --include-comment=<root>, or copy it in with --copy=__assets/_libs/inc.html',
				);
				expect(said).toContain('--copy=htdocs/footer.html');
			}, 60_000);

			test('fails the run for a file outside of the root', () => {
				const said = refusedRun('refused-outside', files, [
					'--include-comment=__assets/_libs',
				]);
				expect(said).toContain(
					'refused: __assets/htdocs/index.pug: htdocs/footer.html is not under the root of --include-comment: name a parent of both as the root, or copy it in with --copy=htdocs/footer.html',
				);
				expect(said).not.toContain('--copy=__assets/_libs/inc.html');
			}, 60_000);

			test('takes the project as the root of files that share no other directory', () => {
				const { output, said } = convertProject('root-project', files, [
					'--include-comment=.',
				]);
				expect(pageOf(output)).toContain('@include(/__assets/_libs/inc.html)');
				expect(pageOf(output)).toContain('@include(/htdocs/footer.html)');
				expect(said.trimEnd().split('\n').at(-1)).toBe(
					'copies of files that are not Pug: 0',
				);
			}, 60_000);

			test('refuses a second --include-comment, which it would drop', () => {
				const said = refusedRun('two-roots', files, [
					'--include-comment=__assets/_libs',
					'--include-comment=htdocs',
				]);
				expect(said).toContain('--include-comment is given more than once');
			}, 60_000);

			test('copies what --copy names, also under the root, and counts each file once', () => {
				const { output, said } = convertProject(
					'copy-named',
					{
						...files,
						'__assets/htdocs/other.pug': 'html\n\tbody\n\t\tinclude /inc.html\n',
					},
					['--include-comment=.', '--copy=__assets/_libs'],
				);
				expect(pageOf(output)).toContain(JSON.stringify('<p>from libs</p>\n'));
				expect(pageOf(output)).toContain('@include(/htdocs/footer.html)');
				expect(said).toContain('(--copy names it)');
				expect(said.trimEnd().split('\n').at(-1)).toBe(
					'copies of files that are not Pug: 1',
				);
			}, 60_000);

			test.each([
				['copy-empty', '--copy=', '--copy=: name a file or a directory that exists'],
				[
					'copy-missing',
					'--copy=__assets/nothing.html',
					'--copy=__assets/nothing.html: name a file or a directory that exists',
				],
				['copy-space', '--copy', '--copy takes its value after "="'],
			])(
				'refuses a --copy that names nothing (%s)',
				(name, flag, message) => {
					expect(refusedRun(name, files, [flag])).toContain(message);
				},
				60_000,
			);

			test.each([
				['missing-file', '/nothing.html', '__assets/_libs/nothing.html'],
				['missing-data', '/data/nothing.html', '__assets/_libs/data/nothing.html'],
			])(
				'fails the run for an include of a file that does not exist (%s)',
				(name, spec, file) => {
					const said = refusedRun(
						name,
						{ '__assets/htdocs/index.pug': `html\n\tbody\n\t\tinclude ${spec}\n` },
						['--include-comment=.'],
					);
					expect(said).toContain(
						`refused: __assets/htdocs/index.pug: ${file} does not exist`,
					);
				},
				60_000,
			);

			// An element whose content is read as text: the build does not expand an @include in it.
			const inText: [string, Record<string, string>][] = [
				[
					'script',
					{
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tscript\n\t\t\tinclude /a.txt\n',
					},
				],
				[
					'style',
					{
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tstyle\n\t\t\tinclude /a.txt\n',
					},
				],
				[
					'title',
					{
						'__assets/htdocs/index.pug':
							'html\n\thead\n\t\ttitle\n\t\t\tinclude /a.txt\n',
					},
				],
				[
					'textarea',
					{
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\ttextarea\n\t\t\tinclude /a.txt\n',
					},
				],
				// The parser of the build reads it as text inside of an `svg` too.
				[
					'a-style-in-an-svg',
					{
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tsvg\n\t\t\tstyle\n\t\t\t\tinclude /a.txt\n',
					},
				],
				[
					'a-pug-file-in-a-script',
					{
						'__assets/_libs/c.pug': 'include /a.txt\n',
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tscript\n\t\t\tinclude /c.pug\n',
					},
				],
				[
					'a-mixin-called-in-a-style',
					{
						'__assets/_libs/m.pug': 'mixin m\n\tinclude /a.txt\n',
						'__assets/htdocs/index.pug':
							'include /m.pug\nhtml\n\tbody\n\t\tstyle\n\t\t\t+m\n',
					},
				],
				[
					'the-block-of-a-mixin-call',
					{
						'__assets/_libs/m.pug': 'mixin m\n\tscript\n\t\tblock\n',
						'__assets/htdocs/index.pug':
							'include /m.pug\nhtml\n\tbody\n\t\t+m\n\t\t\tinclude /a.txt\n',
					},
				],
				[
					'a-block-that-a-mixin-hands-on',
					{
						'__assets/_libs/m.pug':
							'mixin outer\n\t+inner\n\t\tblock\nmixin inner\n\tscript\n\t\tblock\n',
						'__assets/htdocs/index.pug':
							'include /m.pug\nhtml\n\tbody\n\t\t+outer\n\t\t\tinclude /a.txt\n',
					},
				],
				[
					'a-block-of-a-layout',
					{
						'__assets/_libs/layout.pug': 'html\n\tbody\n\t\tstyle\n\t\t\tblock css\n',
						'__assets/htdocs/index.pug':
							'extends /layout.pug\nblock css\n\tinclude /a.txt\n',
					},
				],
				[
					'a-block-in-a-file-that-a-layout-includes-in-a-style',
					{
						'__assets/_libs/x.pug': 'block css\n',
						'__assets/_libs/layout.pug':
							'html\n\tbody\n\t\tstyle\n\t\t\tinclude /x.pug\n',
						'__assets/htdocs/index.pug':
							'extends /layout.pug\nblock css\n\tinclude /a.txt\n',
					},
				],
				[
					'a-style-around-a-block-in-a-file-that-a-layout-includes',
					{
						'__assets/_libs/x.pug': 'style\n\tblock css\n',
						'__assets/_libs/layout.pug': 'html\n\tbody\n\t\tinclude /x.pug\n',
						'__assets/htdocs/index.pug':
							'extends /layout.pug\nblock css\n\tinclude /a.txt\n',
					},
				],
				[
					'a-block-in-a-mixin-that-a-layout-calls',
					{
						'__assets/_libs/m.pug': 'mixin m\n\tstyle\n\t\tblock css\n',
						'__assets/_libs/layout.pug': 'include /m.pug\nhtml\n\tbody\n\t\t+m\n',
						'__assets/htdocs/index.pug':
							'extends /layout.pug\nblock css\n\tinclude /a.txt\n',
					},
				],
				[
					'a-block-of-the-layout-of-a-layout',
					{
						'__assets/_libs/base.pug': 'html\n\tbody\n\t\tstyle\n\t\t\tblock css\n',
						'__assets/_libs/layout.pug': 'extends /base.pug\n',
						'__assets/htdocs/index.pug':
							'extends /layout.pug\nblock css\n\tinclude /a.txt\n',
					},
				],
				[
					'two-files-down',
					{
						'__assets/_libs/c.pug': 'include /d.pug\n',
						'__assets/_libs/d.pug': 'include /a.txt\n',
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tscript\n\t\t\tinclude /c.pug\n',
					},
				],
				[
					'a-mixin-block-in-a-branch',
					{
						'__assets/_libs/m.pug': 'mixin m(a)\n\tif a\n\t\tscript\n\t\t\tblock\n',
						'__assets/htdocs/index.pug':
							'include /m.pug\nhtml\n\tbody\n\t\t+m(true)\n\t\t\tinclude /a.txt\n',
					},
				],
				[
					'a-tag-named-by-interpolation',
					{
						'__assets/htdocs/index.pug':
							'- var t = "script"\nhtml\n\tbody\n\t\t#{t}\n\t\t\tinclude /a.txt\n',
					},
				],
				[
					'xmp',
					{
						'__assets/htdocs/index.pug': 'html\n\tbody\n\t\txmp\n\t\t\tinclude /a.txt\n',
					},
				],
			];
			test.each(inText)(
				'fails the run for an @include that would be in the text of an element (%s)',
				(name, project) => {
					const source = { '__assets/_libs/a.txt': 'a\n', ...project };
					const said = refusedRun(`text-${name}`, source, ['--include-comment=.']);
					expect(said).toContain(
						'__assets/_libs/a.txt is included in an element whose content is read as text',
					);
					const copied = convertProject(`text-copied-${name}`, source, [
						'--include-comment=.',
						'--copy=__assets/_libs/a.txt',
					]);
					expect(copied.said.trimEnd().split('\n').at(-1)).toBe(
						'copies of files that are not Pug: 1',
					);
				},
				60_000,
			);

			test('writes the @include of a mixin that no text element calls, beside one that does', () => {
				const { said } = convertProject(
					'text-beside',
					{
						'__assets/_libs/a.txt': 'a\n',
						'__assets/_libs/m.pug':
							'mixin inside\n\tp a\nmixin outside\n\tinclude /a.txt\n',
						'__assets/htdocs/index.pug':
							'include /m.pug\nhtml\n\tbody\n\t\tscript\n\t\t\t+inside\n\t\t+outside\n',
					},
					['--include-comment=.'],
				);
				expect(said).not.toContain('refused:');
				expect(
					readFileSync(
						path.join(root, 'text-beside-out', '__assets/_libs/m.tsx'),
						'utf8',
					),
				).toContain('@include(/__assets/_libs/a.txt)');
			}, 60_000);

			test.each([
				['iframe', 'html\n\tbody\n\t\tiframe\n\t\t\tinclude /a.txt\n', {}],
				[
					'the-block-of-a-mixin-whose-namesake-writes-it-in-a-script',
					'include /box.pug\nhtml\n\tbody\n\t\t+box\n\t\t\tinclude /a.txt\n',
					{
						'__assets/_libs/box.pug': 'mixin box\n\tdiv\n\t\tblock\n',
						'__assets/htdocs/other.pug':
							'include /other-box.pug\nhtml\n\tbody\n\t\t+box\n',
						'__assets/_libs/other-box.pug': 'mixin box\n\tscript\n\t\tblock\n',
					},
				],
				[
					'the-block-of-a-mixin-with-a-mixin-inside-it',
					'include /box.pug\nhtml\n\tbody\n\t\t+box\n\t\t\tinclude /a.txt\n',
					{
						'__assets/_libs/box.pug':
							'mixin box\n\tmixin helper\n\t\tscript\n\t\t\tblock\n\tdiv\n\t\tblock\n',
					},
				],
			])(
				'writes the @include where the build expands it (%s)',
				(name, page, others) => {
					const { said } = convertProject(
						`expanded-${name}`,
						{
							'__assets/_libs/a.txt': 'a\n',
							'__assets/htdocs/index.pug': page,
							...others,
						},
						['--include-comment=.'],
					);
					expect(said).not.toContain('refused:');
				},
				60_000,
			);

			test('fails the run for a file that no page uses, unless --skip leaves it out', () => {
				const source = {
					'__assets/_libs/dead.pug': 'include /nothing.html\n',
					'__assets/htdocs/index.pug': 'html\n\tbody\n',
				};
				expect(refusedRun('dead-file', source)).toContain('nothing.html does not exist');
				const { said } = convertProject('dead-file-skipped', source, ['--skip=dead.pug']);
				expect(said).not.toContain('refused:');
			}, 60_000);

			test('fails the run for an include with a filter, which --copy would not apply either', () => {
				const said = refusedRun(
					'refused-filter',
					{
						'__assets/_libs/a.md': '# a\n',
						'__assets/htdocs/index.pug': 'html\n\tbody\n\t\tinclude:markdown /a.md\n',
					},
					['--copy=__assets/_libs'],
				);
				expect(said).toContain(
					'refused: __assets/htdocs/index.pug: __assets/_libs/a.md is included with a filter (:markdown), which is not applied: write it by hand',
				);
			}, 60_000);

			test.each([
				['a-script', '| <script>', '| </script>'],
				['a-conditional-comment', '<!--[if IE]>', '<![endif]-->'],
			])(
				'fails the run for an @include between lines of HTML that make it text (%s)',
				(name, open, close) => {
					const said = refusedRun(
						`raw-lines-${name}`,
						{
							'__assets/_libs/a.html': '<p>a</p>\n',
							'__assets/htdocs/index.pug': `html\n\tbody\n\t\t${open}\n\t\tinclude /a.html\n\t\t${close}\n`,
						},
						['--include-comment=.'],
					);
					expect(said).toContain('a.html is included in an element whose content');
				},
				60_000,
			);

			test('writes the @include after lines of HTML that close what they open', () => {
				const { said } = convertProject(
					'raw-lines-closed',
					{
						'__assets/_libs/a.html': '<p>a</p>\n',
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\t<!-- c -->\n\t\t| <script></script>\n\t\tinclude /a.html\n',
					},
					['--include-comment=.'],
				);
				expect(said).not.toContain('refused:');
			}, 60_000);

			test.each([
				['in-a-directory-of-the-data', '/data/sub/x.html', 'data/sub/x.html'],
				['not-a-data-file', '/data/x.svg', 'data/x.svg'],
			])(
				'writes an @include for a file of the data directory that is no value of the data (%s)',
				(name, spec, file) => {
					const { output } = convertProject(
						`data-${name}`,
						{
							[`__assets/_libs/${file}`]: '<p>x</p>\n',
							'__assets/htdocs/index.pug': `html\n\tbody\n\t\tinclude ${spec}\n`,
						},
						['--include-comment=__assets/_libs'],
					);
					expect(pageOf(output)).toContain(`@include(/${file})`);
					expect(pageOf(output)).not.toContain('props.data');
				},
				60_000,
			);

			test('counts no copy for an empty file that no output has', () => {
				const { said } = convertProject(
					'copy-empty-dropped',
					{
						'__assets/_libs/a.txt': '',
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tdiv(data-a="")\n\t\t\tmixin unused\n\t\t\t\tinclude /a.txt\n',
					},
					['--copy=__assets/_libs'],
				);
				expect(said.trimEnd().split('\n').at(-1)).toBe(
					'copies of files that are not Pug: 0',
				);
			}, 60_000);

			test('gives the blocks and the vars of a page to the layout of its layout', () => {
				const { output } = convertProject('layout-chain', {
					'__assets/_libs/base.pug':
						'block vars\n\t- var title = "base"\nhtml\n\thead\n\t\ttitle= title\n\tbody\n\t\tblock content\n',
					'__assets/_libs/mid.pug':
						'extends /base.pug\nblock vars\n\t- var title = "mid"\n',
					'__assets/_libs/none.pug': 'extends /base.pug\n',
					'__assets/htdocs/index.pug':
						'extends /mid.pug\nblock vars\n\t- var title = "page"\nblock content\n\tp page\n',
				});
				const read = (file: string) => readFileSync(path.join(output, file), 'utf8');
				expect(read('__assets/_libs/none.tsx')).toContain('...(props as any).slots');
				expect(typeErrorsOf(output)).toBe('');
			}, 120_000);

			test('names only --copy for a file outside of the project', () => {
				mkdirSync(root, { recursive: true });
				writeFileSync(path.join(root, 'shared.html'), '<p>shared</p>\n');
				const said = refusedRun(
					'refused-outside-project',
					{
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tinclude ../../../shared.html\n',
					},
					['--include-comment=.'],
				);
				expect(said).toContain('--copy=../shared.html');
				expect(said).not.toContain('name a parent');
			}, 60_000);

			test('does not say that a file is copied in by a run that writes nothing', () => {
				const said = refusedRun('refused-with-copy', files, ['--copy=__assets/_libs']);
				expect(said).toContain('refused:');
				expect(said).not.toContain('is copied in,');
			}, 60_000);

			test('does not count a copy that no output has', () => {
				const { said } = convertProject(
					'copy-dropped',
					{
						'__assets/_libs/a.txt': 'dropped\n',
						'__assets/htdocs/index.pug':
							'html\n\tbody\n\t\tdiv\n\t\t\tmixin unused\n\t\t\t\tinclude /a.txt\n',
					},
					['--copy=__assets/_libs'],
				);
				expect(said.trimEnd().split('\n').at(-1)).toBe(
					'copies of files that are not Pug: 0',
				);
			}, 60_000);
		});

		test('converts a mixin defined in the branch of an else if', () => {
			const { output, said } = convertProject('nested-mixin-else-if', {
				'__assets/htdocs/index.pug': `- var a = false
- var b = true
html
	body
		if a
			p a
		else if b
			mixin foo
				p foo
			+foo
`,
			});
			expect(said).not.toContain('not converted');
			const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
			expect(page).toContain('function Foo(');
			expect(page).toContain('<Foo {...props}');
		}, 60_000);

		test.each([
			['include-comment-empty', '--include-comment='],
			['include-comment-missing', '--include-comment=__assets/nothing'],
			['include-comment-project', '--include-comment=.'],
			['include-comment-outside', '--include-comment=..'],
			['include-comment-absolute', '--include-comment=/'],
		])(
			'refuses an --include-comment that names no directory inside of the project (%s)',
			(name, flag) => {
				const { status, said } = failedRun(
					name,
					{ '__assets/htdocs/index.pug': 'html\n\tbody\n' },
					[flag],
				);
				// Behavior change: the project itself (`.`) is a root
				// expect(status).toBe(1); // previous
				expect(status).toBe(name === 'include-comment-project' ? 0 : 1);
				// expect(said).toContain(`${flag}: name the directory that is the root of the includeComment preset, from the project (for example --include-comment=__assets/_libs)`); // previous
				expect(
					said.includes(
						`${flag}: name the directory that is the root of the includeComment preset, from the project (for example --include-comment=__assets/_libs)`,
					),
				).toBe(name !== 'include-comment-project');
			},
			60_000,
		);

		test('fails the run when a mixin defined inside a tag takes the name of another mixin of the module', () => {
			const { status, said } = failedRun('nested-mixin-collision', {
				'__assets/htdocs/index.pug': `mixin item
	| a
html
	body
		mixin item
			| b
		+item
`,
			});
			expect(status).toBe(1);
			expect(said).toContain(
				'not converted: __assets/htdocs/index.pug: the mixin item is defined twice in the file: write it by hand',
			);
		}, 60_000);

		describe('a mixin defined inside a tag of a file of mixins or of a page that extends a layout', () => {
			const layout = {
				'__assets/_libs/layouts/base.pug': 'html\n\tbody\n\t\tblock content\n',
			};
			const page = (file: string) => ({
				'__assets/htdocs/index.pug': `include ${file}\nhtml\n\tbody\n\t\t+c-a\n`,
			});

			test.each([
				[
					'file of mixins: a write outside',
					{
						'__assets/_libs/component/c-a.pug': `mixin c-a
	- var n = 0
	div
		mixin inner
			- n++
			p= n
		+inner
`,
						...page('/component/c-a.pug'),
					},
					'__assets/_libs/component/c-a.pug: the mixin inner assigns to n, which it does not declare (Pug writes it outside of the mixin): write it by hand',
				],
				[
					'file of mixins: the name of an included mixin',
					{
						'__assets/_libs/component/c-b.pug': 'mixin c-b\n\tp b\n',
						'__assets/_libs/component/c-a.pug': `include /component/c-b.pug
mixin c-a
	div
		mixin c-b
			p own
		+c-b
`,
						...page('/component/c-a.pug'),
					},
					'__assets/_libs/component/c-a.pug: the mixin c-b is defined in the file, and a file it includes has one of the same name: write it by hand',
				],
				[
					'file of mixins: a name twice',
					{
						'__assets/_libs/component/c-a.pug': `mixin c-a
	div
		mixin item
			p inner
		+item
mixin item
	p top
`,
						...page('/component/c-a.pug'),
					},
					'__assets/_libs/component/c-a.pug: the mixin item is defined twice in the file: write it by hand',
				],
				[
					'page that extends a layout: a write outside',
					{
						...layout,
						'__assets/htdocs/index.pug': `extends /layouts/base.pug
block content
	- var n = 0
	mixin inner
		- n++
		p= n
	+inner
`,
					},
					'__assets/htdocs/index.pug: the mixin inner assigns to n, which it does not declare (Pug writes it outside of the mixin): write it by hand',
				],
				[
					'page that extends a layout: the name of an included mixin',
					{
						...layout,
						'__assets/_libs/component/c-b.pug': 'mixin c-b\n\tp b\n',
						'__assets/htdocs/index.pug': `extends /layouts/base.pug
block content
	include /component/c-b.pug
	mixin c-b
		p own
	+c-b
`,
					},
					'__assets/htdocs/index.pug: the mixin c-b is defined in the file, and a file it includes has one of the same name: write it by hand',
				],
			])(
				'fails the run (%s)',
				(name, files, message) => {
					const { status, said } = failedRun(
						`nested-mixin-stop-${name.replaceAll(/\W+/g, '-')}`,
						files,
					);
					expect(status).toBe(1);
					expect(said).toContain(`not converted: ${message}`);
				},
				60_000,
			);

			test('leaves out the mixins that nothing calls, also one that only another left out calls', () => {
				const { output } = convertProject('nested-mixin-uncalled-chain', {
					...layout,
					'__assets/_libs/component/c-a.pug': `mixin c-a
	div
		mixin x
			p x
		mixin y
			+x
		mixin z
			p z
		+z
`,
					'__assets/htdocs/index.pug': `extends /layouts/base.pug
block content
	include /component/c-a.pug
	mixin u
		p u
	mixin w
		+u
	+c-a
`,
				});
				const mixins = readFileSync(
					path.join(output, '__assets/_libs/component/c-a.tsx'),
					'utf8',
				);
				expect(mixins).toContain('function Z(');
				expect(mixins).not.toMatch(/function [XY]\(/);
				const index = readFileSync(
					path.join(output, '__assets/htdocs/index.tsx'),
					'utf8',
				);
				expect(index).not.toMatch(/function [UW]\(/);
				expect(typeErrorsOf(output)).toBe('');
			}, 120_000);

			test('writes a mixin defined inside a tag that a pre calls in a file of mixins, and in a file that a pre includes', () => {
				const { output, said } = convertProject('nested-mixin-pre', {
					'__assets/_libs/component/c-a.pug': `mixin c-a
	div
		mixin inner
			span i
		pre
			+inner
`,
					'__assets/_libs/component/c-text.pug': `div
	mixin t
		span t
	+t
`,
					'__assets/htdocs/index.pug': `include /component/c-a.pug
html
	body
		+c-a
		pre
			include /component/c-text.pug
`,
				});
				expect(said).not.toContain('not converted');
				const mixins = readFileSync(
					path.join(output, '__assets/_libs/component/c-a.tsx'),
					'utf8',
				);
				expect(mixins).toContain('<InnerPre {...props}');
				const text = readFileSync(
					path.join(output, '__assets/_libs/component/c-text.tsx'),
					'utf8',
				);
				expect(text).toContain('function TPre(');
				expect(text).toContain('<TPre {...props}');
				expect(typeErrorsOf(output)).toBe('');
			}, 120_000);
		});

		test('keeps and warns of a declaration whose code may do something, of each kind', () => {
			const { said } = convertProject('declarations-effects', {
				'__assets/htdocs/index.pug': `- const made = new Date()
- let c
- const set = (c = 1)
- const { d = f() } = page
- const gone = delete page.x
- const fn = () => track()
html
	body
		p= c
`,
			});
			for (const name of ['made', 'set', 'd', 'gone']) {
				expect(said).toContain(
					`warning: __assets/htdocs/index.pug: nothing reads ${name}, and its code may do something, so it is written: write it by hand`,
				);
			}
			// A function written in the code is not run where it is written: it can go.
			expect(said).not.toContain('nothing reads fn');
		}, 60_000);

		test('takes from the props of a mixin only what is still read when a declaration goes', () => {
			const { output } = convertProject('declarations-mixin-props', {
				'__assets/_libs/component/c-a.pug': `mixin c-a(label = "a")
	- const t = title
	p= label
`,
				'__assets/htdocs/index.pug':
					'include /component/c-a.pug\nhtml\n\tbody\n\t\t+c-a\n',
			});
			const mixins = readFileSync(
				path.join(output, '__assets/_libs/component/c-a.tsx'),
				'utf8',
			);
			expect(mixins).not.toContain('const t ');
			expect(mixins).not.toMatch(/\btitle\b/);
			expect(typeErrorsOf(output)).toBe('');
		}, 120_000);

		describe('the layout of a sidecar and of a front matter', () => {
			const layouts: Record<string, string> = {
				'__assets/_libs/layouts/price.pug': 'html\n\tbody\n\t\tblock content\n',
				'__assets/htdocs/price/index.pug':
					'extends /layouts/price.pug\nblock content\n\tp x\n',
				'__assets/htdocs/price/index.json':
					'{\n\t"title": "T",\n\t"layout": "price.pug"\n}\n',
				'__assets/htdocs/about.html':
					'---\ntitle: T\nlayout: "layouts/price.pug"\n---\n<p>layout: price.pug</p>\n',
				'__assets/htdocs/gone.html': '<p>x</p>\n',
				'__assets/htdocs/gone.json': '{ "layout": "gone.pug" }\n',
				'__assets/htdocs/plain.html': '<p>x</p>\n',
				'__assets/htdocs/plain.json': '{ "layout": "price" }\n',
				'__assets/_libs/data/frag.html': '<hr>\n',
			};

			test('writes a copy of the sidecar and of the page with the extension left out, and says which', () => {
				const { project, output, said } = convertProject('layout', layouts);
				const copy = (file: string) => readFileSync(path.join(output, file), 'utf8');
				expect(copy('__assets/htdocs/price/index.json')).toBe(
					'{\n\t"title": "T",\n\t"layout": "price"\n}\n',
				);
				expect(copy('__assets/htdocs/about.html')).toBe(
					'---\ntitle: T\nlayout: "layouts/price"\n---\n<p>layout: price.pug</p>\n',
				);
				expect(said).toContain('layout rewritten: __assets/htdocs/price/index.json');
				expect(said).toContain('layout rewritten: __assets/htdocs/about.html');
				expect(
					readFileSync(path.join(project, '__assets/htdocs/price/index.json'), 'utf8'),
				).toContain('price.pug');
			});

			test('warns of a layout that names no converted file, and still writes the name without the extension', () => {
				const { output, said } = convertProject('layout-gone', layouts);
				expect(said).toContain(
					'warning: __assets/htdocs/gone.json: layout "gone.pug" names no converted file',
				);
				expect(readFileSync(path.join(output, '__assets/htdocs/gone.json'), 'utf8')).toBe(
					'{ "layout": "gone" }\n',
				);
			});

			test('rewrites the layout of the top level, whatever comes before it, and a name with $ as it is', () => {
				const { output, said } = convertProject('layout-edge', {
					'__assets/htdocs/nested.html': '<p>x</p>\n',
					'__assets/htdocs/bad.html': '<p>x</p>\n',
					'__assets/htdocs/nested.json':
						'{ "blocks": { "layout": "price.pug" }, "layout": "price.pug" }\n',
					'__assets/htdocs/dollar.json': '{ "layout": "a$&b.pug" }\n',
					'__assets/htdocs/dollar.html': '---\nlayout: "a$&b.pug"\n---\n<p>x</p>\n',
					'__assets/htdocs/bad.json': '{ "layout": "price.pug", }\n',
				});
				const copy = (file: string) => readFileSync(path.join(output, file), 'utf8');
				expect(copy('__assets/htdocs/nested.json')).toBe(
					'{ "blocks": { "layout": "price.pug" }, "layout": "price" }\n',
				);
				expect(copy('__assets/htdocs/dollar.json')).toBe('{ "layout": "a$&b" }\n');
				expect(copy('__assets/htdocs/dollar.html')).toBe(
					'---\nlayout: "a$&b"\n---\n<p>x</p>\n',
				);
				expect(said).toContain(
					'warning: __assets/htdocs/bad.json: not valid JSON, the layout "price.pug" is not rewritten',
				);
				expect(existsSync(path.join(output, '__assets/htdocs/bad.json'))).toBe(false);
			});

			test('rewrites the layout of a front matter in each way it is written, and warns of one it does not read', () => {
				const page = (front: string) => `---\n${front}\n---\n<p>x</p>\n`;
				// A byte order mark, which a text editor of Windows may put first in a file.
				const bom = String.fromCodePoint(0xfe_ff);
				const { output, said } = convertProject('layout-forms', {
					'__assets/htdocs/bom.html': bom + page('layout: layouts/price.pug'),
					'__assets/_libs/layouts/price.pug': 'html\n\tbody\n\t\tblock content\n',
					'__assets/htdocs/unquoted.html': page('layout: layouts/price.pug'),
					'__assets/htdocs/single.html': page("layout: 'layouts/price.pug'"),
					'__assets/htdocs/comment.html': page('layout: "layouts/price.pug" # c'),
					'__assets/htdocs/crlf.html':
						'---\r\nlayout: layouts/price.pug\r\n---\r\n<p>x</p>\r\n',
					'__assets/htdocs/spaced.html': page('layout : layouts/price.pug'),
					'__assets/htdocs/slash.html': page('layout: /layouts/price.pug'),
					'__assets/htdocs/gone.html': page('layout: gone.pug'),
					'__assets/htdocs/unmatched.html': page('layout: "a#b.pug"'),
					'__assets/htdocs/body.html': '---\ntitle: T\n---\n<p>layout: price.pug</p>\n',
					'__assets/htdocs/dup.html': '<p>x</p>\n',
					'__assets/htdocs/escaped.html': '<p>x</p>\n',
					// The last of two keys is the one that JSON.parse reads.
					'__assets/htdocs/dup.json':
						'{"layout":"other.pug","x":1,"layout":"layouts/price.pug"}\n',
					'__assets/htdocs/escaped.json': '{ "layout": "layouts/price\\u002epug" }\n',
				});
				const copy = (file: string) => readFileSync(path.join(output, file), 'utf8');
				expect(copy('__assets/htdocs/unquoted.html')).toBe(page('layout: layouts/price'));
				expect(copy('__assets/htdocs/single.html')).toBe(page("layout: 'layouts/price'"));
				expect(copy('__assets/htdocs/comment.html')).toBe(
					page('layout: "layouts/price" # c'),
				);
				expect(copy('__assets/htdocs/crlf.html')).toBe(
					'---\r\nlayout: layouts/price\r\n---\r\n<p>x</p>\r\n',
				);
				expect(copy('__assets/htdocs/bom.html')).toBe(
					bom + page('layout: layouts/price'),
				);
				expect(copy('__assets/htdocs/spaced.html')).toBe(page('layout : layouts/price'));
				expect(copy('__assets/htdocs/slash.html')).toBe(page('layout: /layouts/price'));
				expect(copy('__assets/htdocs/gone.html')).toBe(page('layout: gone'));
				expect(copy('__assets/htdocs/dup.json')).toBe(
					'{"layout":"other.pug","x":1,"layout":"layouts/price"}\n',
				);
				for (const file of ['unmatched.html', 'body.html', 'escaped.json']) {
					expect(existsSync(path.join(output, '__assets/htdocs', file))).toBe(false);
				}
				// Exactly these: a name that a converted file ends with, with or without a leading
				// `/`, is not warned of.
				expect(said.split('\n').filter((line) => line.startsWith('warning:'))).toEqual([
					'warning: __assets/htdocs/escaped.json: the layout "layouts/price.pug" is not rewritten',
					'warning: __assets/htdocs/gone.html: layout "gone.pug" names no converted file',
					'warning: __assets/htdocs/unmatched.html: the layout of the front matter is not rewritten',
				]);
			});

			test('reads a front matter whose fences have spaces or tabs at the end of their lines, as kamado does', () => {
				const bom = String.fromCodePoint(0xfe_ff);
				const { output } = convertProject('layout-fences', {
					'__assets/_libs/layouts/price.pug': 'html\n\tbody\n\t\tblock content\n',
					'__assets/htdocs/open.html': '--- \nlayout: layouts/price.pug\n---\n<p>x</p>\n',
					'__assets/htdocs/close.html':
						'---\nlayout: layouts/price.pug\n--- \n<p>x</p>\n',
					'__assets/htdocs/tab.html':
						'---\t\nlayout: layouts/price.pug\n---\t\n<p>x</p>\n',
					'__assets/htdocs/bom.html':
						bom + '--- \nlayout: layouts/price.pug\n--- \n<p>x</p>\n',
					// not a fence to kamado either: `----` does not close the front matter
					'__assets/htdocs/dashes.html':
						'---\nlayout: layouts/price.pug\n----\n<p>x</p>\n',
					// an empty front matter is the whole of it: what follows is the body, even when
					// it holds a line like a layout between two `---`
					'__assets/htdocs/empty.html':
						'---\n---\nlayout: layouts/price.pug\n---\n<p>x</p>\n',
					'__assets/htdocs/empty-spaced.html':
						'--- \n--- \nlayout: layouts/price.pug\n---\n<p>x</p>\n',
				});
				const copy = (file: string) =>
					readFileSync(path.join(output, '__assets/htdocs', file), 'utf8');
				expect(copy('open.html')).toBe('--- \nlayout: layouts/price\n---\n<p>x</p>\n');
				expect(copy('close.html')).toBe('---\nlayout: layouts/price\n--- \n<p>x</p>\n');
				expect(copy('tab.html')).toBe('---\t\nlayout: layouts/price\n---\t\n<p>x</p>\n');
				expect(copy('bom.html')).toBe(
					bom + '--- \nlayout: layouts/price\n--- \n<p>x</p>\n',
				);
				for (const file of ['dashes.html', 'empty.html', 'empty-spaced.html']) {
					expect(existsSync(path.join(output, '__assets/htdocs', file))).toBe(false);
				}
			});

			test('does not warn of a layout that a converted file is', () => {
				const { said } = convertProject('layout-clean', layouts);
				// Only `gone.json` of the fixture names a layout that no converted file is.
				expect(said.split('\n').filter((line) => line.startsWith('warning:'))).toEqual([
					'warning: __assets/htdocs/gone.json: layout "gone.pug" names no converted file',
				]);
			});

			test('reads a JSON only when a page of its name is next to it, whatever the page is written in', () => {
				const named = '{ "layout": "layouts/price.pug" }\n';
				const { output, said } = convertProject('layout-sidecars', {
					'__assets/_libs/layouts/price.pug': 'html\n\tbody\n\t\tblock content\n',
					'__assets/htdocs/home.pug':
						'extends /layouts/price.pug\nblock content\n\tp x\n',
					'__assets/htdocs/home.json': named,
					'__assets/htdocs/faq.html': '<p>x</p>\n',
					'__assets/htdocs/faq.json': named,
					'__assets/htdocs/about.tsx': 'export default () => null;\n',
					'__assets/htdocs/about.json': named,
					'__assets/htdocs/legacy.jsx': 'export default () => null;\n',
					'__assets/htdocs/legacy.json': named,
					// No page of the name: data, not the sidecar of a page.
					'__assets/htdocs/lone.json': named,
					'__assets/_libs/data/menu.json': '{ "layout": "gone.pug" }\n',
				});
				for (const file of ['home', 'faq', 'about', 'legacy']) {
					expect(
						readFileSync(path.join(output, `__assets/htdocs/${file}.json`), 'utf8'),
					).toBe('{ "layout": "layouts/price" }\n');
				}
				expect(existsSync(path.join(output, '__assets/htdocs/lone.json'))).toBe(false);
				expect(existsSync(path.join(output, '__assets/_libs/data/menu.json'))).toBe(
					false,
				);
				expect(said).not.toContain('lone.json');
				expect(said).not.toContain('menu.json');
			});

			test('does not write a file whose layout is not a pug', () => {
				const { output, said } = convertProject('layout-plain', layouts);
				expect(existsSync(path.join(output, '__assets/htdocs/plain.json'))).toBe(false);
				expect(existsSync(path.join(output, '__assets/_libs/data/frag.html'))).toBe(
					false,
				);
				expect(said).not.toContain('plain.json');
			});
		});

		describe('case / when, and the mixins of a layout', () => {
			// A converted page as a function of its props, rendered by the runtime of kamado.
			// The classic JSX transform of esbuild stands in for the compiler of the build: what
			// is compared is what the converted code evaluates to, against what Pug 3.0.3 wrote
			// for the same template and locals (Pug is not a dependency of this repository). That
			// transform runs the children of `<html static>` before it, so the page says that it is
			// static by its meta, as a page without an `<html>` does.
			const load = (output: string, page: string) => {
				const shim = path.join(root, 'jsx-shim.js');
				writeFileSync(
					shim,
					`import { Fragment, k } from ${JSON.stringify(path.join(dist, 'runtime.js'))};
export const _Fragment = Fragment;
export const _h = (type, props, ...children) =>
	k(type, children.length === 0 ? { ...props } : { ...props, children: children.length === 1 ? children[0] : children });
`,
				);
				const outfile = path.join(output, `${page.replaceAll('/', '-')}.cjs`);
				const source = path.join(output, '__assets/htdocs', `${page}.tsx`);
				buildSync({
					stdin: {
						contents: `import * as page from ${JSON.stringify(source)};
import { render } from ${JSON.stringify(path.join(dist, 'runtime.js'))};
export default (props) =>
	render(page.default, { ...props, meta: { ...page.meta, ...props.meta, kdStatic: true } });
`,
						resolveDir: output,
					},
					bundle: true,
					format: 'cjs',
					platform: 'node',
					outfile,
					jsx: 'transform',
					jsxFactory: '_h',
					jsxFragment: '_Fragment',
					inject: [shim],
					alias: { 'kamado/jsx': path.join(dist, 'index.js') },
					logLevel: 'silent',
				});
				const module = createRequire(import.meta.url)(outfile) as {
					default: (props: Record<string, unknown>) => string;
				};
				return (props: Record<string, unknown> = {}) =>
					module
						.default(props)
						.replace(/^<!DOCTYPE html>/i, '')
						// The runtime writes the head that a page leaves out.
						.replace('<head></head>', '')
						// The runtime writes this between two texts that are next to each other.
						.replaceAll('<!-- -->', '');
			};

			// A page whose body is the given Pug.
			const body = (code: string) =>
				`html\n  body\n${code.replaceAll(/^(?=.)/gm, '    ')}`;

			const CASE_PAGES: Record<string, string> = {
				'__assets/htdocs/issue.pug': `- const kind = 'a'
html
  body
    case kind
      when 'a'
        p A
      when 'b'
        p B
      default
        p other
`,
				'__assets/htdocs/fall.pug': body(
					"case k\n  when 'a'\n  when 'b'\n    p AB\n  default\n    p D\n  when 'c'\n    p C\n    | t\n",
				),
				'__assets/htdocs/strict.pug': body(
					"case k\n  when '1'\n    p S\n  when 1\n    p N\n  when 'x', 'y'\n    p C\n",
				),
				'__assets/htdocs/brk.pug': body(
					"case k\n  when 'a'\n    - break\n  when 'b'\n    p 1\n    - break\n    p 2\n",
				),
				'__assets/htdocs/brkif.pug': body(
					"case k\n  when 'a'\n    if x\n      p X\n      - break\n    else if y\n      p Y\n    p A\n",
				),
				'__assets/htdocs/nest.pug': body(
					"each v in ['a','b']\n  case v\n    when k\n      case v\n        when 'a': b x\n        default: i y\n    default\n      p= v\n",
				),
				'__assets/htdocs/pre.pug': body(
					"pre\n  case k\n    when 'a'\n      | a\n      |  b\n",
				),
				'__assets/htdocs/assign.pug': body(
					"- var q = '0'\ncase k\n  when 'a'\n    - q = 'q'\n    p A\np= q\n",
				),
				'__assets/htdocs/defines.pug': body(
					"case k\n  when 'a'\n    mixin g\n      p g\n    +g\n",
				),
				'__assets/htdocs/branchvars.pug': body(
					"if x\n  - var cls = 'a'\n  p(class=cls) 1\nelse\n  - var cls = 'b'\n  p(class=cls) 2\n",
				),
			};

			describe('case / when', () => {
				let output: string;
				let said: string;
				beforeAll(() => {
					({ output, said } = convertProject('case-pages', CASE_PAGES));
				}, 60_000);

				const page = (name: string) =>
					readFileSync(path.join(output, `__assets/htdocs/${name}.tsx`), 'utf8');
				const wrap = (html: string) => `<html><body>${html}</body></html>`;

				test.each([
					['issue', {}, '<p>A</p>'],
					['fall', { k: 'a' }, '<p>AB</p>'],
					['fall', { k: 'b' }, '<p>AB</p>'],
					['fall', { k: 'c' }, '<p>C</p>t'],
					['fall', { k: 'z' }, '<p>D</p>'],
					['strict', { k: 1 }, '<p>N</p>'],
					['strict', { k: '1' }, '<p>S</p>'],
					// Pug writes `case 'x', 'y':`, which matches the last value only.
					['strict', { k: 'x' }, ''],
					['strict', { k: 'y' }, '<p>C</p>'],
					['brk', { k: 'a' }, ''],
					['brk', { k: 'b' }, '<p>1</p>'],
					['brk', { k: 'z' }, ''],
					['brkif', { k: 'a', x: 1 }, '<p>X</p>'],
					['brkif', { k: 'a', y: 1 }, '<p>Y</p><p>A</p>'],
					['brkif', { k: 'a' }, '<p>A</p>'],
					['nest', { k: 'a' }, '<b>x</b><p>b</p>'],
					['nest', { k: 'b' }, '<p>a</p><i>y</i>'],
					['pre', { k: 'a' }, '<pre>a\n b</pre>'],
					['assign', { k: 'a' }, '<p>A</p><p>q</p>'],
					['assign', { k: 'z' }, '<p>0</p>'],
					['defines', { k: 'a' }, '<p>g</p>'],
					['branchvars', { x: 1 }, '<p class="a">1</p>'],
					['branchvars', { x: 0 }, '<p class="b">2</p>'],
				])('renders %s with %o as Pug does', (name, props, html) => {
					expect(load(output, name)(props)).toBe(wrap(html));
				});

				test('writes each case of the switch with braces', () => {
					expect(page('issue')).toContain("case 'a': {");
					expect(page('issue')).toContain('default: {');
				});

				test('warns of a when whose values are joined by a comma, which match the last only', () => {
					expect(said).toContain(
						"warning: __assets/htdocs/strict.pug: when 'x', 'y' matches only the last value, as in Pug: write one `when` for each",
					);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			test.each([
				[
					'declared in a when and read after the case',
					"case k\n  when 'a'\n    - var q = 'q'\n    p A\np= q\n",
					'q is declared inside an if, a case or a tag and read outside of it (Pug keeps it): write it by hand',
				],
				[
					'declared in an if and read after it',
					"if k\n  - var q = 'q'\n  p A\np= q\n",
					'q is declared inside an if, a case or a tag and read outside of it (Pug keeps it): write it by hand',
				],
				[
					'declared in a tag of an if and read after the tag',
					"if k\n  div\n    - var q = 'q'\n  p= q\n",
					'q is declared inside an if, a case or a tag and read outside of it (Pug keeps it): write it by hand',
				],
				[
					'a break inside an each',
					"case k\n  when 'a'\n    each v in [1]\n      - break\n",
					'- break is converted only as a statement of a when, or of an if in it: write it by hand',
				],
				[
					'a break inside a tag',
					"case k\n  when 'a'\n    div\n      - break\n",
					'- break is converted only as a statement of a when, or of an if in it: write it by hand',
				],
			])('fails the run for %s', (name, code, message) => {
				const { status, said } = failedRun(`case-stop-${name.replaceAll(/\W+/g, '-')}`, {
					'__assets/htdocs/index.pug': body(code),
				});
				expect(status).toBe(1);
				expect(said).toContain(`not converted: __assets/htdocs/index.pug: ${message}`);
			});

			test('fails the run when a file included after an if reads a variable of the if', () => {
				const { status, said } = failedRun('case-stop-include', {
					'__assets/_libs/component/part.pug': 'p= q\n',
					'__assets/htdocs/index.pug': body(
						"if k\n  - var q = 'q'\n  p A\ninclude /component/part.pug\n",
					),
				});
				expect(status).toBe(1);
				expect(said).toContain(
					'not converted: __assets/htdocs/index.pug: q is declared inside an if, a case or a tag',
				);
			});

			test('fails the run when a mixin called after an if reads a variable of the if', () => {
				const { status, said } = failedRun('case-stop-mixin', {
					'__assets/htdocs/index.pug': `mixin g\n  p= q\n${body("if k\n  - var q = 'q'\n  p A\n+g\n")}`,
				});
				expect(status).toBe(1);
				expect(said).toContain(
					'not converted: __assets/htdocs/index.pug: q is declared inside an if, a case or a tag',
				);
			});

			test('converts an include after an if that does not read the variable of the if', () => {
				const { output } = convertProject('case-include-unread', {
					'__assets/_libs/component/part.pug': 'p part\n',
					'__assets/htdocs/index.pug': body(
						"if k\n  - var q = 'q'\n  p= q\ninclude /component/part.pug\n",
					),
				});
				expect(load(output, 'index')({ k: 1 })).toBe(
					'<html><body><p>q</p><p>part</p></body></html>',
				);
			});

			const G = 'mixin g(n)\n  p= n\n';
			const SLOT = 'html\n  body\n    block content\n';
			const CALL = "block content\n  +g('a')\n";
			const child = (layout: string, code: string) =>
				`extends /layouts/${layout}.pug\n${code}`;

			const LAYOUT_PAGES: Record<string, string> = {
				'__assets/_libs/mixin/m.pug': G,
				'__assets/_libs/mixin/b.pug': G,
				'__assets/_libs/mixin/a.pug': 'include /mixin/b.pug\nmixin o\n  p o\n',
				'__assets/_libs/mixin/only.pug': 'include /mixin/b.pug\n',
				'__assets/_libs/mixin/x.pug': 'mixin g(n)\n  p x#{n}\n',
				'__assets/_libs/mixin/y.pug': 'include /mixin/x.pug\n',
				'__assets/_libs/mixin/z.pug': 'mixin g(n)\n  p z#{n}\n',
				'__assets/_libs/layouts/top-layout.pug': G + SLOT,
				'__assets/htdocs/top.pug': child('top-layout', CALL),
				'__assets/_libs/layouts/inner-layout.pug':
					'html\n  body\n    mixin g(n)\n      p= n\n    block content\n',
				'__assets/htdocs/inner.pug': child('inner-layout', CALL),
				'__assets/_libs/layouts/head-layout.pug':
					'html\n  head\n    include /mixin/m.pug\n  body\n    block content\n',
				'__assets/htdocs/head.pug': child('head-layout', CALL),
				'__assets/_libs/layouts/root-layout.pug': G + SLOT,
				'__assets/_libs/layouts/middle-layout.pug':
					'extends /layouts/root-layout.pug\nblock content\n  div\n    block inner\n',
				'__assets/htdocs/grand.pug': child('middle-layout', "block inner\n  +g('a')\n"),
				'__assets/htdocs/transitive.pug':
					"include /mixin/a.pug\nhtml\n  body\n    +g('a')\n    +o\n",
				'__assets/htdocs/bare.pug':
					"include /mixin/only.pug\nhtml\n  body\n    +g('a')\n",
				'__assets/_libs/layouts/ptrans-layout.pug': `include /mixin/a.pug\n${SLOT}`,
				'__assets/htdocs/ptrans.pug': child('ptrans-layout', CALL),
				'__assets/_libs/layouts/plain-layout.pug': SLOT,
				'__assets/htdocs/childinc.pug': child(
					'plain-layout',
					`include /mixin/m.pug\n${CALL}`,
				),
				'__assets/_libs/layouts/withm-layout.pug': `include /mixin/m.pug\n${SLOT}`,
				'__assets/htdocs/sameinc.pug': child(
					'withm-layout',
					`include /mixin/m.pug\n${CALL}`,
				),
				'__assets/htdocs/childmixin.pug': child(
					'top-layout',
					"mixin h\n  +g('h')\nblock content\n  +h\n",
				),
				'__assets/_libs/layouts/pre-layout.pug': `mixin g\n  | a\n  |   b\n${SLOT}`,
				'__assets/htdocs/pre.pug': child('pre-layout', 'block content\n  pre\n    +g\n'),
				'__assets/_libs/layouts/blk-layout.pug': `mixin w\n  div\n    block\n${SLOT}`,
				'__assets/htdocs/blk.pug': child('blk-layout', 'block content\n  +w\n    p in\n'),
				'__assets/_libs/layouts/const-layout.pug': `- const T = 't'\nmixin g(n)\n  p= n + T\n${SLOT}`,
				'__assets/htdocs/const.pug': child('const-layout', CALL),
				'__assets/_libs/layouts/vars-layout.pug': `block vars\n  - var T = 'base'\nmixin g(n)\n  p= n + T\n${SLOT}`,
				'__assets/htdocs/vars.pug': child(
					'vars-layout',
					`block vars\n  - var T = 'child'\n${CALL}`,
				),
				'__assets/_libs/layouts/inline-layout.pug':
					"block vars\n  - var T = 'base'\nmixin g(n)\n  p= n + T\nhtml\n  body\n    +g('b')\n    block content\n",
				'__assets/htdocs/inline.pug': child('inline-layout', 'block content\n  p x\n'),
				'__assets/_libs/layouts/chain-layout.pug': `mixin a\n  +b\nmixin b\n  p b\n${SLOT}`,
				'__assets/htdocs/chain.pug': child('chain-layout', 'block content\n  +a\n'),
				'__assets/_libs/layouts/iconst-layout.pug': `- const T = 't'\nhtml\n  body\n    mixin g(n)\n      p= n + T\n    block content\n`,
				'__assets/htdocs/iconst.pug': child('iconst-layout', CALL),
				'__assets/_libs/layouts/ipre-layout.pug':
					'html\n  body\n    mixin g\n      | a\n      |   b\n    block content\n',
				'__assets/htdocs/ipre.pug': child(
					'ipre-layout',
					'block content\n  pre\n    +g\n',
				),
				'__assets/_libs/layouts/iroot-layout.pug':
					'html\n  body\n    mixin g(n)\n      p= n\n    block content\n',
				'__assets/_libs/layouts/imiddle-layout.pug':
					'extends /layouts/iroot-layout.pug\n',
				'__assets/htdocs/igrand.pug': child('imiddle-layout', CALL),
				'__assets/htdocs/dup.pug':
					"include /mixin/z.pug\ninclude /mixin/y.pug\nhtml\n  body\n    +g('a')\n",
			};

			describe('the mixins of a layout and of the files an include reaches', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('layout-mixins', LAYOUT_PAGES));
				}, 60_000);

				test.each([
					['top', '<p>a</p>'],
					['inner', '<p>a</p>'],
					['grand', '<div><p>a</p></div>'],
					['transitive', '<p>a</p><p>o</p>'],
					['bare', '<p>a</p>'],
					['ptrans', '<p>a</p>'],
					['childinc', '<p>a</p>'],
					['sameinc', '<p>a</p>'],
					['childmixin', '<p>h</p>'],
					['pre', '<pre>a\n  b</pre>'],
					['blk', '<div><p>in</p></div>'],
					['const', '<p>at</p>'],
					['vars', '<p>achild</p>'],
					['inline', '<p>bbase</p><p>x</p>'],
					['chain', '<p>b</p>'],
					// A mixin inside a tag of a layout, which the layout exports for the page.
					['iconst', '<p>at</p>'],
					['ipre', '<pre>a\n  b</pre>'],
					['igrand', '<p>a</p>'],
					// The later definition wins, as in Pug.
					['dup', '<p>xa</p>'],
				])('renders %s as Pug does', (name, html) => {
					expect(load(output, name)()).toBe(`<html><body>${html}</body></html>`);
				});

				test('renders the mixin that a layout includes in its head', () => {
					expect(load(output, 'head')()).toBe('<html><body><p>a</p></body></html>');
				});

				test('imports the component of the layout and its mixins in one statement', () => {
					const page = readFileSync(path.join(output, '__assets/htdocs/top.tsx'), 'utf8');
					expect(page).toContain(
						"import TopLayout, { G } from '../_libs/layouts/top-layout.tsx';",
					);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			const NAME_PAGES: Record<string, string> = {
				// The component of a file is named after the file: an import of the same name is
				// given another one.
				'__assets/_libs/layouts/same.pug': SLOT,
				'__assets/htdocs/same.pug': child('same', 'block content\n  p x\n'),
				'__assets/_libs/component/header.pug': 'header x\n',
				'__assets/htdocs/header.pug': body('include /component/header.pug\n'),
				'__assets/_libs/a/box.pug': 'p A\n',
				'__assets/_libs/b/box.pug': 'p B\n',
				'__assets/htdocs/boxes.pug': body(
					'include /a/box.pug\ninclude /b/box.pug\npre\n  include /a/box.pug\n  include /b/box.pug\n',
				),
				'__assets/_libs/mixin/named.pug': 'mixin named\n  p i\nmixin other\n  p o\n',
				'__assets/htdocs/named.pug': `include /mixin/named.pug\n${body('+other\n+named\npre\n  +named\n')}`,
				// A parameter that the body does not read is not taken from the props.
				'__assets/htdocs/params.pug': `mixin g(n)\n  p x\nmixin h({ a, b } = {})\n  p= a\nmixin i(a, b = a)\n  p y\n${body("+g('1')\n+h({ a: 'A', b: 'B' })\n+i('2')\n")}`,
				// What the block of a call declares stays in the block.
				'__assets/htdocs/blockvar.pug': `mixin w\n  div\n    block\n${body('+w\n  - var q = 1\n  p= q\np= q\n')}`,
				'__assets/htdocs/blockshadow.pug': `mixin w\n  div\n    block\n${body('- var q = 0\n+w\n  - var q = 1\n  p= q\np= q\n')}`,
				'__assets/htdocs/blockassign.pug': `mixin w\n  div\n    block\n${body('+w\n  - z = 1\n  p= z\np= z\n')}`,
				// A mixin inside a tag of an included file.
				'__assets/_libs/component/inner.pug':
					"- const T = 't'\ndiv\n  mixin g(n)\n    p= n + T\n",
				'__assets/htdocs/incinner.pug': body("include /component/inner.pug\n+g('a')\n"),
				// The component and the mixins of one file come with one statement.
				'__assets/_libs/mixin/both.pug': 'mixin g\n  p g\np body\n',
				'__assets/htdocs/bodyinc.pug': body('include /mixin/both.pug\n+g\n'),
				'__assets/_libs/layouts/base.pug': `mixin base\n  p b\n${SLOT}`,
				'__assets/htdocs/basemixin.pug': child('base', 'block content\n  +base\n'),
			};

			describe('the names of imports, parameters, blocks and included mixins', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('name-pages', NAME_PAGES));
				}, 60_000);

				const wrap = (html: string) => `<html><body>${html}</body></html>`;

				test.each<[string, Record<string, unknown>, string]>([
					['same', {}, '<p>x</p>'],
					['header', {}, '<header>x</header>'],
					['boxes', {}, '<p>A</p><p>B</p><pre><p>A</p><p>B</p></pre>'],
					['named', {}, '<p>o</p><p>i</p><pre><p>i</p></pre>'],
					['params', {}, '<p>x</p><p>A</p><p>y</p>'],
					['blockvar', {}, '<div><p>1</p></div><p></p>'],
					['blockvar', { q: 'L' }, '<div><p>1</p></div><p>L</p>'],
					['blockshadow', {}, '<div><p>1</p></div><p>0</p>'],
					['blockassign', {}, '<div><p>1</p></div><p>1</p>'],
					['incinner', {}, '<div></div><p>at</p>'],
					['bodyinc', {}, '<p>body</p><p>g</p>'],
					['basemixin', {}, '<p>b</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(wrap(html));
				});

				test('imports the component and the mixins of an included file in one statement', () => {
					const page = readFileSync(
						path.join(output, '__assets/htdocs/bodyinc.tsx'),
						'utf8',
					);
					expect(page).toContain(
						"import BothBody, { G } from '../_libs/mixin/both.tsx';",
					);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			test.each([
				[
					'a mixin inside a tag of an included file reads a variable of that file',
					{
						'__assets/_libs/component/c.pug': '- var v = k\ndiv\n  mixin g\n    p= v\n',
						'__assets/htdocs/index.pug': body('include /component/c.pug\n+g\n'),
					},
					'the mixin g of __assets/_libs/component/c.pug reads v, which its file declares and a file that includes it cannot pass: write it by hand',
				],
				[
					'a mixin inside a mixin of a layout reads a parameter of that mixin',
					{
						'__assets/_libs/layouts/base.pug': `mixin a(x)\n  mixin g\n    p= x\n${SLOT}`,
						'__assets/htdocs/index.pug': child('base', 'block content\n  +g\n'),
					},
					'the mixin g of __assets/_libs/layouts/base.pug reads x, which the layout or a file that it includes declares and a page that extends it cannot pass: write it by hand',
				],
			])('fails the run when %s', (name, files, message) => {
				const { status, said } = failedRun(
					`inner-stop-${name.replaceAll(/\W+/g, '-')}`,
					files,
				);
				expect(status).toBe(1);
				expect(said).toContain(`not converted: __assets/htdocs/index.pug: ${message}`);
			});

			const INC_G = { '__assets/_libs/mixin/m.pug': 'mixin g\n  p inc\n' };
			const SCOPE_PAGES: Record<string, string> = {
				...INC_G,
				// The definition after the include wins, as in Pug.
				'__assets/htdocs/over.pug': `include /mixin/m.pug\nmixin g\n  p own\n${body('+g\n')}`,
				// The default of a parameter reads a variable of the page.
				'__assets/htdocs/defaults.pug': `mixin g(a = title, b = a)\n  p= b\n${body("+g\n- var title = 'V'\n+g\n")}`,
				// What of a pattern nothing reads is left out.
				'__assets/htdocs/patterns.pug': `mixin g({ list: [a, b], o: { c, d } = {} })\n  p= b\n  p= d\nmixin h({ list: [{ e, f }] })\n  p= f\n${body('+g({ list: [1, 2], o: { c: 3, d: 4 } })\n+h({ list: [{ e: 5, f: 6 }] })\n')}`,
				'__assets/htdocs/arrays.pug': `mixin g([a, b], c)\n  p= b\n  p= c\nmixin h([d] = [9])\n  p= d\n${body('+g([1, 2], 3)\n+h\n')}`,
				// The layout reads the name before the block that declares it, or in a loop of
				// its own name.
				'__assets/_libs/layouts/before.pug':
					'html\n  body\n    p= t\n    block content\n    each u in [2]\n      p= u\n',
				'__assets/htdocs/before.pug': child(
					'before',
					'block content\n  - var t = 1\n  - var u = 3\n  p= t\n',
				),
			};

			describe('the order of definitions, defaults and patterns of parameters', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('scope-pages', SCOPE_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['over', {}, '<p>own</p>'],
					['defaults', { title: 'T' }, '<p>T</p><p>V</p>'],
					['patterns', {}, '<p>2</p><p>4</p><p>6</p>'],
					['arrays', {}, '<p>2</p><p>3</p><p>9</p>'],
					['before', { t: 'L' }, '<p>L</p><p>1</p><p>2</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			test.each([
				[
					'a mixin is defined before an include that has one of the same name',
					{
						...INC_G,
						'__assets/htdocs/index.pug': `mixin g\n  p own\ninclude /mixin/m.pug\n${body('+g\n')}`,
					},
					'the mixin g is defined before an include that has one of the same name (Pug uses the included one): write it by hand',
				],
				[
					'a mixin is called between an include and a definition of the same name',
					{
						...INC_G,
						'__assets/htdocs/index.pug': `include /mixin/m.pug\n+g\nmixin g\n  p own\n+g\n`,
					},
					'the mixin g is called before its definition and after an include that has one of the same name (Pug calls the included one): write it by hand',
				],
				[
					'the layout reads a variable that a block of the page declares',
					{
						'__assets/_libs/layouts/base.pug':
							'html\n  body\n    block content\n    p= t\n',
						'__assets/htdocs/index.pug': child(
							'base',
							'block content\n  - var t = 1\n  p x\n',
						),
					},
					'the layout reads t, which a block of the page declares (Pug reads that value): declare it in the layout or in block vars: write it by hand',
				],
				[
					'a loop variable takes the name of a component',
					{
						'__assets/htdocs/index.pug': `mixin item(n)\n  p= n\n${body("each Item in ['a']\n  +item(Item)\n")}`,
					},
					'the variable Item takes the name of a component that is rendered where it is seen: rename the variable',
				],
				[
					'a variable takes the name of an included component',
					{
						'__assets/_libs/component/box.pug': 'p box\n',
						'__assets/htdocs/index.pug': body(
							'- var Box = 1\ninclude /component/box.pug\np= Box\n',
						),
					},
					'the variable Box takes the name of a component that is rendered where it is seen: rename the variable',
				],
			])('fails the run when %s', (name, files, message) => {
				const { status, said } = failedRun(
					`scope-stop-${name.replaceAll(/\W+/g, '-')}`,
					files,
				);
				expect(status).toBe(1);
				expect(said).toContain(`not converted: __assets/htdocs/index.pug: ${message}`);
			});

			const COMMENT_PAGES: Record<string, string> = {
				// A comment with a block is its text, as Pug writes it.
				'__assets/htdocs/block.pug': body(
					'//\n  hello\n  block\n//[if IE]\n  p x\n// head\n  p y\n//- gone\n  p z\n',
				),
				// The comments of a file of mixins are written where it is included.
				'__assets/_libs/mixin/noted.pug': '// from file\nmixin m\n  p m\n//- gone\n',
				'__assets/htdocs/noted.pug': body('include /mixin/noted.pug\n+m\n'),
				// Two files with a mixin of one name, each called after its include.
				'__assets/_libs/mixin/a.pug': 'mixin m\n  p a\n',
				'__assets/_libs/mixin/b.pug': 'mixin m\n  p b\n',
				'__assets/htdocs/twice.pug': body(
					'include /mixin/a.pug\n+m\ninclude /mixin/b.pug\n+m\n',
				),
				// What is called has the name of its own, so the one of the if is not read.
				'__assets/_libs/component/own.pug': "- var cls = 'c'\np= cls\n",
				'__assets/htdocs/own.pug': `mixin m({ cls })\n  p= cls\n${body("if x\n  - var cls = 'a'\n  p= cls\n+m({ cls: 'z' })\ninclude /component/own.pug\n")}`,
			};

			describe('comments, and names that are used again', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('comment-pages', COMMENT_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['block', {}, '<!--hello\nblock--><!--[if IE]p x--><!-- headp y-->'],
					['noted', {}, '<!-- from file--><p>m</p>'],
					['twice', {}, '<p>a</p><p>b</p>'],
					['own', { x: 1 }, '<p>a</p><p>z</p><p>c</p>'],
					['own', {}, '<p>z</p><p>c</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			// A mixin that reads the value a name has at the call, not the one it began with.
			test.each([
				['assigns again', "- var t = 'a'\n- t = 'b'\n", '    mixin a\n      p= t\n'],
				[
					'changes with a method',
					"- var t = []\n- t.push('x')\n",
					'    mixin a\n      p= t\n',
				],
				[
					'changes with a method, for a mixin at its top',
					"- var t = []\n- t.push('x')\nmixin a\n  p= t\n",
					'',
				],
			])(
				'fails the run when the layout %s a variable that its mixin reads',
				(name, head, inside) => {
					const { status, said } = failedRun(`mutated-${name.replaceAll(/\W+/g, '-')}`, {
						'__assets/_libs/layouts/base.pug': `${head}html\n  body\n${inside}    block content\n`,
						'__assets/htdocs/index.pug': child('base', 'block content\n  +a\n'),
					});
					expect(status).toBe(1);
					expect(said).toContain(
						'not converted: __assets/htdocs/index.pug: the mixin a of __assets/_libs/layouts/base.pug reads t, which the layout or a file that it includes declares and a page that extends it cannot pass: write it by hand',
					);
				},
			);

			const Q = '- var q = 1\n';
			const EDGE_PAGES: Record<string, string> = {
				// A `let` of an if shadows, and an assignment after it writes the outer one.
				'__assets/htdocs/shadow.pug': body(
					'- var q = 0\nif k\n  - let q = 1\n  p= q\np= q\n',
				),
				'__assets/htdocs/after.pug': body(`if k\n  ${Q}  p= q\n- q = 2\np= q\n`),
				'__assets/htdocs/loop.pug': body(`if k\n  ${Q}  p= q\neach q in [2]\n  p= q\n`),
				'__assets/htdocs/param.pug': `mixin g\n  +h(1)\nmixin h(q)\n  p= q\n${body(`if k\n  ${Q}  p= q\n+g\n`)}`,
				// A function declared again after an if that did not run.
				'__assets/htdocs/refn.pug': body(
					'if k\n  - var f = 1\n  p= f\n- function f() { return 2 }\np= f()\n',
				),
				// The value of a `case` does not hide a variable of its name.
				'__assets/htdocs/subject.pug': body(
					"- var _case = 'v'\ncase k\n  when true\n    p= _case\n",
				),
				'__assets/htdocs/effect.pug': body(
					'- var n = 0\ncase k\n  when n++, true\n    p a\np= n\n',
				),
				// A default that nothing reads still runs.
				'__assets/htdocs/run.pug': `mixin g(d = l.push('x'))\n  p y\n${body("- var l = ['a']\n+g\np= l.join()\n")}`,
				// Patterns: what is read of an array, a default and a rest (which Pug takes only of
				// an object in an array).
				'__assets/htdocs/rest.pug': `mixin g({ list: [{ e = 'd' }, f] })\n  p= e\nmixin h({ list: [{ e: x, f }] })\n  p= x\nmixin i({ list: [{ c, ...s }, z] })\n  p= s.d\nmixin k({ list: [{ c, ...s }, z] })\n  p= c\n${body('+g({ list: [{}, 1] })\n+h({ list: [{ e: 2 }] })\n+i({ list: [{ d: 3 }] })\n+k({ list: [{ c: 4 }] })\n')}`,
				// The names of a module: `XBody`, the type of the props, a mixin inside a tag.
				'__assets/_libs/component/x-body.pug': 'p xb\n',
				'__assets/_libs/component/x.pug':
					'mixin x1\n  p x1\ninclude /component/x-body.pug\np x\n',
				'__assets/_libs/component/page-props.pug': 'p pp\n',
				'__assets/_libs/mixin/f.pug': 'mixin o\n  div\n    mixin g\n      p g\n',
				'__assets/htdocs/names.pug': body(
					'include /component/x.pug\ninclude /component/page-props.pug\ninclude /mixin/f.pug\n+o\n+g\n',
				),
				// A mixin of the file is not called where it is defined.
				'__assets/_libs/mixin/m.pug': 'mixin g\n  p inc\n',
				'__assets/htdocs/deferred.pug': `include /mixin/m.pug\nmixin h\n  +g\nmixin g\n  p own\n${body('+h\n')}`,
				'__assets/_libs/layouts/plain.pug': SLOT,
				'__assets/htdocs/childown.pug': child(
					'plain',
					'include /mixin/m.pug\nmixin g\n  p own\nblock content\n  +g\n',
				),
				// Each name around a mixin of a layout ends with what declares it.
				'__assets/_libs/layouts/loop.pug':
					'html\n  body\n    each v in [1]\n      p= v\n    mixin g\n      p= v\n    block content\n',
				'__assets/htdocs/around.pug': child('loop', 'block content\n  +g\n'),
				// A mixin of a layout that itself extends one is exported for the page that calls it.
				'__assets/_libs/layouts/base-layout.pug': SLOT,
				'__assets/_libs/layouts/mid-layout.pug':
					'extends /layouts/base-layout.pug\nmixin g(n)\n  p= n\nblock content\n  block inner\n',
				'__assets/htdocs/mid.pug': child('mid-layout', "block inner\n  +g('a')\n"),
				// A default that only runs: an object, one that reads the parameter before it,
				// and one that runs before a parameter that is read.
				'__assets/htdocs/object.pug': `mixin g(x = {k: 1, j: String(1)})\n  p y\n${body('+g\n')}`,
				'__assets/htdocs/before.pug': `mixin g(a, b = l.push(a))\n  p y\n${body("- var l = ['s']\n+g('t')\np= l.join()\n")}`,
				'__assets/htdocs/order.pug': `mixin g(a = l.push('1'), b = l.push('2'))\n  p= b\n${body("- var l = ['s']\n+g\np= l.join()\n")}`,
				// The parameter of a mixin in an include hides the name of the if.
				'__assets/_libs/mixin/n.pug': 'mixin own(q)\n  p= q\n+own(3)\n',
				'__assets/htdocs/hidden.pug': body(
					`if k\n  ${Q}  p= q\ninclude /mixin/n.pug\n+own(2)\n`,
				),
				// An array that a call does not give is not that of the caller.
				'__assets/htdocs/arrays.pug': `mixin inner([a, b] = ['x', 'y'])\n  p= a\nmixin outer([c, d])\n  p= d\n  +inner\n${body("+outer(['p', 'q'])\n")}`,
				// A parameter that a call does not give is not the value of the same name that the
				// caller or the page has.
				'__assets/htdocs/omitted.pug': `mixin heading(title)\n  p= title\nmixin inner(x = 'd')\n  p= x\nmixin card({ lead, sub = 's' })\n  p= lead\n  p= sub\nmixin typed(data, pages)\n  p= data\nmixin outer(x, lead)\n  +inner\n  +card({ sub: 't' })\n${body("- var item = { lead: 'L' }\n+outer('o', 'l')\n+heading\n+typed\n+card(item)\n")}`,
				// The mixins of a file that extends a layout, and of its layout, where it is included.
				'__assets/_libs/layouts/lib-layout.pug':
					'mixin lg\n  p lg\ndiv\n  block content\n',
				'__assets/_libs/component/e.pug':
					'extends /layouts/lib-layout.pug\nmixin eg\n  p eg\nblock content\n  p c\n',
				'__assets/htdocs/incext.pug': body('include /component/e.pug\n+eg\n+lg\n'),
				// A mixin of a page that nothing calls writes nothing.
				'__assets/htdocs/unused.pug': child(
					'plain',
					'mixin spare\n  p u\nblock content\n  p c\n',
				),
				// A name that changes is not a constant of the layout.
				'__assets/_libs/layouts/changed.pug': `- var t = 'a'\n- t = 'b'\nhtml\n  body\n    mixin g\n      p= t\n    mixin h\n      p h\n    +g\n    block content\n`,
				'__assets/htdocs/changed.pug': child('changed', 'block content\n  +h\n'),
				'__assets/_libs/layouts/consts.pug':
					"- const A = 'a'\n- const B = A + 'b'\nhtml\n  body\n    mixin g\n      p= B\n    block content\n",
				'__assets/htdocs/consts.pug': child('consts', 'block content\n  +g\n'),
				'__assets/htdocs/spare.pug': child(
					'plain',
					'mixin idle\n  each v in [1]\n    p= v\nblock content\n  p c\n',
				),
				// What a mixin that nothing calls asks of a layout is not asked.
				'__assets/_libs/layouts/unasked.pug':
					'- var t = k\nmixin g\n  p= t\nhtml\n  body\n    block content\n',
				'__assets/htdocs/unasked.pug': child(
					'unasked',
					'mixin spare\n  +g\nblock content\n  p c\n',
				),
			};

			describe('the paths that only some inputs take', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('edge-pages', EDGE_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['shadow', { k: true }, '<p>1</p><p>0</p>'],
					['after', { k: true }, '<p>1</p><p>2</p>'],
					['loop', { k: true }, '<p>1</p><p>2</p>'],
					['refn', { k: false }, '<p>2</p>'],
					['param', { k: true }, '<p>1</p><p>1</p>'],
					['subject', { k: true }, '<p>v</p>'],
					['effect', { k: true }, '<p>a</p><p>1</p>'],
					['run', {}, '<p>y</p><p>a,x</p>'],
					['rest', {}, '<p>d</p><p>2</p><p>3</p><p>4</p>'],
					['names', {}, '<p>xb</p><p>x</p><p>pp</p><div></div><p>g</p>'],
					['deferred', {}, '<p>own</p>'],
					['childown', {}, '<p>own</p>'],
					['around', { v: 'V' }, '<p>1</p><p>V</p>'],
					['changed', {}, '<p>b</p><p>h</p>'],
					['consts', {}, '<p>ab</p>'],
					['mid', {}, '<p>a</p>'],
					['object', {}, '<p>y</p>'],
					['before', {}, '<p>y</p><p>s,t</p>'],
					['order', {}, '<p>3</p><p>s,1,2</p>'],
					['hidden', { k: true }, '<p>1</p><p>3</p><p>2</p>'],
					['arrays', {}, '<p>q</p><p>x</p>'],
					[
						'omitted',
						{ title: 'T', sub: 'S', x: 'X' },
						'<p>d</p><p></p><p>t</p><p></p><p></p><p>L</p><p>s</p>',
					],
					['incext', {}, '<div><p>c</p></div><p>eg</p><p>lg</p>'],
					['unused', {}, '<p>c</p>'],
					['spare', {}, '<p>c</p>'],
					['unasked', {}, '<p>c</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			// Pug's parameters are of the mixin alone: what the mixin calls reads the variables
			// of the template under the same names.
			const ofMixin = (file: string, calls: string) =>
				`include /mixin/${file}.pug\n${body(calls)}`;
			const ARG_PAGES: Record<string, string> = {
				'__assets/_libs/mixin/crumbs.pug':
					'mixin crumbs\n  p= label\nmixin list(label)\n  p= label\n  +crumbs\n',
				'__assets/htdocs/crumbs.pug': ofMixin('crumbs', "+list\n+list('x')\n"),
				'__assets/_libs/mixin/local.pug':
					"mixin leaf\n  p= v\nmixin wrap\n  - var v = 'own'\n  p= v\n  +leaf\n",
				'__assets/htdocs/local.pug': ofMixin('local', '+wrap\n'),
				'__assets/_libs/mixin/chain.pug':
					"mixin last\n  p= label\nmixin mid(label)\n  p= label\n  +last\nmixin first(label)\n  +mid('m')\n",
				'__assets/htdocs/chain.pug': ofMixin('chain', "+first('t')\n"),
				'__assets/_libs/mixin/renamed.pug':
					'mixin m({ label: own })\n  p= own\n  p= label\n',
				'__assets/htdocs/renamed.pug': ofMixin('renamed', "+m({})\n+m({ label: 'k' })\n"),
				'__assets/_libs/mixin/keys.pug':
					'mixin tail\n  p= title\nmixin card({ title } = {})\n  p= title\n  +tail\n',
				'__assets/htdocs/keys.pug': ofMixin(
					'keys',
					"+card({})\n+card({ title: 'c' })\n+card\n",
				),
				'__assets/_libs/mixin/spread.pug': 'mixin m({ a }, b)\n  p= a\n  p= b\n',
				'__assets/htdocs/spread.pug': `- var item = { a: 'x', b: 'leak' }\n${ofMixin(
					'spread',
					"+m(item)\n+m(item, 'y')\n+m({ a: 'o', b: 'z' }, 'w')\n",
				)}`,
				'__assets/_libs/mixin/closure.pug':
					'mixin box(label)\n  div\n    mixin show\n      p= label\n    +show\n',
				'__assets/htdocs/closure.pug': ofMixin('closure', "+box('b')\n"),
				'__assets/_libs/part/label.pug': 'p= label\n',
				'__assets/_libs/mixin/boxed.pug':
					'mixin boxed(label)\n  include /part/label.pug\n',
				'__assets/htdocs/part.pug': ofMixin('boxed', "+boxed('b')\n"),
				'__assets/_libs/part/leaf.pug': 'include /mixin/crumbs.pug\n+crumbs\n',
				'__assets/_libs/mixin/framed.pug':
					'mixin framed(label)\n  p= label\n  include /part/leaf.pug\n',
				'__assets/htdocs/through.pug': ofMixin('framed', "+framed('f')\n"),
				'__assets/_libs/mixin/site.pug':
					'mixin host\n  p= pkg.production.host\nmixin m(site)\n  p= site\n  +host\n',
				'__assets/htdocs/site.pug': ofMixin('site', "+m('s')\n+m\n"),
				'__assets/_libs/data/frag.html': '<b>f</b>',
				'__assets/_libs/mixin/frag.pug':
					'mixin n(data)\n  include /data/frag.html\n  p= data\n',
				'__assets/htdocs/frag.pug': ofMixin('frag', "+n\n+n('d')\n"),
			};

			describe('the arguments of a mixin are its own', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('arg-pages', ARG_PAGES));
				}, 60_000);

				const HOST = { site: { host: 'h' }, pkg: { production: { host: 'h' } } };
				test.each<[string, Record<string, unknown>, string]>([
					['crumbs', { label: 'G' }, '<p></p><p>G</p><p>x</p><p>G</p>'],
					['local', { v: 'G' }, '<p>own</p><p>G</p>'],
					['chain', { label: 'G' }, '<p>m</p><p>G</p>'],
					['renamed', { label: 'P' }, '<p></p><p>P</p><p>k</p><p>P</p>'],
					['keys', { title: 'P' }, '<p></p><p>P</p><p>c</p><p>P</p><p></p><p>P</p>'],
					['spread', {}, '<p>x</p><p></p><p>x</p><p>y</p><p>o</p><p>w</p>'],
					['closure', { label: 'G' }, '<div><p>b</p></div>'],
					['part', { label: 'G' }, '<p>b</p>'],
					// A mixin of a file that a mixin includes is defined inside of it.
					['through', { label: 'G' }, '<p>f</p><p>f</p>'],
					['site', HOST, '<p>s</p><p>h</p><p></p><p>h</p>'],
					['frag', { data: { frag: '<b>f</b>' } }, '<b>f</b><p></p><b>f</b><p>d</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);

				test('takes every key of PageProps as the name of a parameter', () => {
					const types = readFileSync(
						path.resolve(import.meta.dirname, '../packages/kamado/src/jsx/index.ts'),
						'utf8',
					);
					const [, members = ''] =
						/export interface PageProps \{\n([\s\S]*?)\n\}/.exec(types) ?? [];
					const keys = [...members.matchAll(/^\treadonly (\w+)\??:/gm)].map((m) => m[1]);
					expect(keys).toContain('page');
					const project = convertProject('page-props-params', {
						'__assets/htdocs/index.pug': `mixin m(${keys.join(', ')})\n${keys
							.map((k) => `  p= ${k}\n`)
							.join('')}${body(`+m(${keys.map((k) => `'${k}'`).join(', ')})\n`)}`,
					});
					expect(typeErrorsOf(project.output)).toBe('');
				}, 120_000);
			});

			const PUG_SCOPE_PAGES: Record<string, string> = {
				// A call without a block writes none, inside of a mixin that was given one.
				'__assets/_libs/mixin/blocks.pug':
					'mixin inner\n  div\n    block\nmixin outer\n  +inner\n  block\n',
				'__assets/htdocs/blocks.pug': ofMixin('blocks', '+outer\n  p x\n'),
				// A file of mixins writes what it includes besides them.
				'__assets/_libs/part/inc.pug': 'p inc\n',
				'__assets/_libs/mixin/beside.pug': 'mixin g0\n  p g\ninclude /part/inc.pug\n',
				'__assets/htdocs/beside.pug': body('div\n  include /mixin/beside.pug\n'),
				// A mixin does not see the variable of a loop around the call.
				'__assets/_libs/mixin/row.pug': 'mixin row\n  p= item\n',
				'__assets/htdocs/looped.pug': `include /mixin/row.pug\n${body("each item in ['loop']\n  +row\n  i= item\n")}`,
				'__assets/_libs/part/vars.pug': "- var T = 'v'\n- var L = ['a', 'b']\n",
				'__assets/htdocs/incvar.pug': body('include /part/vars.pug\np= T\np= L[1]\n'),
				'__assets/_libs/layouts/own.pug': 'div\n  block content\n    p default\n',
				'__assets/_libs/part/ext.pug': 'extends /layouts/own.pug\n',
				'__assets/_libs/layouts/outer.pug':
					'html\n  body\n    include /part/ext.pug\n    block content\n',
				'__assets/htdocs/incblock.pug':
					'extends /layouts/outer.pug\nblock content\n  p X\n',
				'__assets/_libs/mixin/whole.pug': "mixin m({ a } = { a: 'd' })\n  p= a\n",
				'__assets/htdocs/whole.pug': ofMixin('whole', "+m\n+m({ a: 'g' })\n"),
				'__assets/_libs/mixin/computed.pug': "mixin m({ ['x']: v })\n  p= v\n",
				'__assets/htdocs/computed.pug': ofMixin('computed', "+m({})\n+m({ x: 'g' })\n"),
				'__assets/_libs/mixin/others.pug': 'mixin m({ ...rest })\n  p= rest.title\n',
				'__assets/htdocs/others.pug': ofMixin('others', "+m({})\n+m({ title: 'g' })\n"),
				'__assets/_libs/mixin/extra.pug': 'mixin m({ a })\n  p= a\n  p= title\n',
				'__assets/htdocs/extra.pug': `- var item = { a: 'x', title: 'other' }\n${ofMixin('extra', '+m(item)\n')}`,
				'__assets/_libs/mixin/named.pug':
					'mixin c(children)\n  p= children\nmixin k(key, ref)\n  p= key\n  p= ref\nmixin o(props, html)\n  //c\n  p= props\n  p= html\nmixin d({ key, html } = {})\n  p= key\n  p= html\n',
				'__assets/htdocs/named.pug': ofMixin(
					'named',
					"+c\n  b blk\n+c('g')\n+k('k', 'r')\n+o('p', 'h')\n+d({ key: 'x', html: 'y' })\n",
				),
				'__assets/_libs/mixin/many.pug':
					'mixin list(head, ...items)\n  p= head\n  each i in items\n    b= i\n',
				'__assets/htdocs/many.pug': ofMixin('many', "+list('h', 'x', 'y')\n+list\n"),
				"__assets/_libs/part/it's.pug": 'p q\n',
				'__assets/htdocs/quoted.pug': body("div\n  include /part/it's.pug\n"),
				'__assets/htdocs/empty.pug': `- var no = false\n${body("mixin m(a)\n  p(class=a) t\n+m\n+m('z')\n")}`,
				'__assets/htdocs/scripted.pug': `- var v = 'a"<b>'\n- var o = { k: 1 }\n${body("script= v\nstyle= v\nscript var t = '#{v}';\nscript.\n  a(#{v}, !{v}, #{none}, #{o});\n  b();\nstyle.\n  .x{c:#{v}}\n")}`,
				'__assets/htdocs/classes.pug': body("div(class='a\"b')\np(class='c&amp;d')\n"),
				'__assets/_libs/layouts/plain.pug': 'html\n  body\n    block content\n',
				'__assets/htdocs/nothing.pug':
					'extends /layouts/plain.pug\nmixin spare\n  +nothing\nblock content\n  p c\n',
			};

			describe('what a component reads is what Pug reads', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('pug-scope-pages', PUG_SCOPE_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['blocks', {}, '<div></div><p>x</p>'],
					['beside', {}, '<div><p>inc</p></div>'],
					['looped', { item: 'G' }, '<p>G</p><i>loop</i>'],
					['incvar', {}, '<p>v</p><p>b</p>'],
					['incblock', {}, '<div><p>default</p></div><p>X</p>'],
					['whole', {}, '<p>d</p><p>g</p>'],
					['computed', { x: 'P' }, '<p></p><p>g</p>'],
					['others', { title: 'P' }, '<p></p><p>g</p>'],
					['extra', { title: 'P' }, '<p>x</p><p>P</p>'],
					[
						'named',
						{},
						'<p></p><p>g</p><p>k</p><p>r</p><!--c--><p>p</p><p>h</p><p>x</p><p>y</p>',
					],
					['many', {}, '<p>h</p><b>x</b><b>y</b><p></p>'],
					['quoted', {}, '<div><p>q</p></div>'],
					['empty', {}, '<p>t</p><p class="z">t</p>'],
					['nothing', {}, '<p>c</p>'],
					[
						'scripted',
						{},
						`<script>a&quot;&lt;b&gt;</script><style>a&quot;&lt;b&gt;</style><script>var t = 'a&quot;&lt;b&gt;';</script><script>a(a&quot;&lt;b&gt;, a"<b>, , [object Object]);\nb();</script><style>.x{c:a&quot;&lt;b&gt;}</style>`,
					],
					['classes', {}, '<div class="a&quot;b"></div><p class="c&amp;amp;d"></p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			const VARIABLE_PAGES: Record<string, string> = {
				'__assets/htdocs/overif.pug': `- var q = 0\nhtml\n  body\n    if k\n      - var q = 1\n      p= q\n    p= q\n`,
				'__assets/_libs/part/set.pug': "- var T = 'v'\n",
				'__assets/_libs/part/show.pug': 'p= T\n',
				'__assets/_libs/part/wrap.pug': 'include /part/show.pug\n',
				'__assets/htdocs/sibling.pug': body(
					'include /part/set.pug\ninclude /part/show.pug\n',
				),
				'__assets/htdocs/nested.pug': body(
					'include /part/set.pug\ninclude /part/wrap.pug\n',
				),
				'__assets/htdocs/early.pug': body('p= T\ninclude /part/set.pug\np= T\n'),
				'__assets/htdocs/maybe.pug': `- var k = false\n${body('if k\n  include /part/set.pug\np= T\n')}`,
				'__assets/htdocs/inside.pug': body('div\n  include /part/set.pug\np= T\n'),
				'__assets/htdocs/redeclared.pug': `- var T = 'a'\n${body('p= T\ninclude /part/set.pug\np= T\n')}`,
				'__assets/htdocs/looping.pug': body(
					'each x in [1]\n  include /part/set.pug\n  p= T\n',
				),
				'__assets/htdocs/twice.pug': body("- var T = 'a'\np= T\n- var T = 'b'\np= T\n"),
				'__assets/htdocs/later.pug': body("p= T\n- var T = 'b'\np= T\n"),
				'__assets/htdocs/kept.pug': body("p= title\n- title = 'b'\np= title\n"),
				'__assets/htdocs/changing.pug': `mixin m\n  p= T\n- var T = 'a'\n${body("+m\n- T = 'b'\n+m\n")}`,
				'__assets/htdocs/counted.pug': body("each x in [1, 2]\n  p= T\n  - T = 'b'\n"),
				'__assets/htdocs/chosen.pug': `- var k = false\n${body("if k\n  - T = 'b'\np= T\n")}`,
				'__assets/_libs/mixin/assigning.pug':
					'mixin show\n  p= current\nmixin nav(id)\n  - current = id\n  +show\n',
				'__assets/htdocs/assigning.pug': ofMixin('assigning', "+nav('a')\n"),
				// What a file that the included one includes does to a variable.
				'__assets/_libs/part/change.pug': "- n++\n- s = 'changed'\n",
				'__assets/_libs/part/start.pug':
					"- var n = 1\n- var s = 'first'\ninclude /part/change.pug\n- var u = 'u'\n",
				'__assets/htdocs/untouched.pug': body('include /part/start.pug\np= u\n'),
				'__assets/_libs/part/last.pug': "- var s = 'first'\ninclude /part/again.pug\n",
				'__assets/_libs/part/again.pug': "- s = 'second'\n",
				'__assets/htdocs/overwritten.pug': body('include /part/last.pug\np= s\n'),
				'__assets/htdocs/assigned.pug': `mixin m\n  p= C.k\n- var C = {}\n${body("+m\n- Object.assign(C, { k: 'b' })\n+m\n")}`,
				'__assets/_libs/part/boxed.pug': 'div\n  include /part/set.pug\n',
				'__assets/htdocs/boxed.pug': body('include /part/boxed.pug\np= T\n'),
			};

			describe('a variable is what Pug has where it is read', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('variable-pages', VARIABLE_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['sibling', {}, '<p>v</p>'],
					['nested', {}, '<p>v</p>'],
					['early', {}, '<p></p><p>v</p>'],
					['early', { T: 'P' }, '<p>P</p><p>v</p>'],
					['maybe', {}, '<p></p>'],
					['maybe', { T: 'P' }, '<p>P</p>'],
					['inside', {}, '<div></div><p>v</p>'],
					['redeclared', {}, '<p>a</p><p>v</p>'],
					['looping', {}, '<p>v</p>'],
					['twice', {}, '<p>a</p><p>b</p>'],
					['later', {}, '<p></p><p>b</p>'],
					['later', { T: 'P' }, '<p>P</p><p>b</p>'],
					['kept', { title: 'P' }, '<p>P</p><p>b</p>'],
					['changing', {}, '<p>a</p><p>b</p>'],
					['counted', { T: 'P' }, '<p>P</p><p>b</p>'],
					['overif', { k: true }, '<p>1</p><p>1</p>'],
					['overif', {}, '<p>0</p>'],
					['chosen', { T: 'P' }, '<p>P</p>'],
					['assigning', {}, '<p>a</p>'],
					['untouched', {}, '<p>u</p>'],
					['overwritten', {}, '<p>second</p>'],
					['boxed', {}, '<div></div><p>v</p>'],
					['assigned', {}, '<p></p><p>b</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			// The variables at the top of a file of mixins, which are constants of its module
			// unless the template changes them.
			const CONSTANT_PAGES: Record<string, string> = {
				'__assets/_libs/mixin/twice.pug': `- var n = 1\n- n = 2\nmixin twice\n  p= n\n`,
				'__assets/_libs/mixin/body.pug': `- var m = 1\np= m\n- m = 2\nmixin after\n  p= m\n`,
				'__assets/_libs/mixin/count.pug': `- var c = 3\n`,
				'__assets/_libs/mixin/nested.pug': `include /mixin/count.pug\nmixin nested\n  p= c\n`,
				'__assets/_libs/mixin/table.pug': `- const TABLE = { a: 1 }\n- const KEYS = Object.keys(TABLE).join()\nmixin table\n  p= KEYS + TABLE.a\n`,
				'__assets/_libs/mixin/one.pug': `- var s = 1\nmixin one\n  p= s\n`,
				'__assets/_libs/mixin/other.pug': `- var s = 1\nmixin other\n  b= s\n`,
				'__assets/_libs/mixin/given.pug': `mixin given(o)\n  - o.push(1)\n  p= o.length\n`,
				'__assets/_libs/mixin/sorted.pug': `mixin sorted\n  p= list.sort().join()\n`,
				'__assets/htdocs/twice.pug': `include /mixin/twice.pug\n${body('+twice\n')}`,
				'__assets/htdocs/after.pug': body(`include /mixin/body.pug\n+after\n`),
				'__assets/htdocs/nested.pug': `include /mixin/nested.pug\n${body('+nested\n')}`,
				'__assets/htdocs/table.pug': `include /mixin/table.pug\n${body('each k in Object.keys(TABLE)\n  b= k\n+table\n')}`,
				'__assets/htdocs/same.pug': `include /mixin/one.pug\ninclude /mixin/other.pug\n${body('+one\n+other\n')}`,
				'__assets/htdocs/before.pug': `- var s = 5\ninclude /mixin/one.pug\n${body('p= s\n+one\n')}`,
				'__assets/htdocs/given.pug': `include /mixin/given.pug\n${body('+given([1])\n+given([])\n')}`,
				'__assets/htdocs/adding.pug': `mixin add(x)\n  - list.push(x)\n${body("- var list = []\np= list.length\n+add('a')\np= list.length\n")}`,
				'__assets/_libs/part/empty.pug': `- var list = []\n`,
				'__assets/htdocs/filling.pug': `mixin add(x)\n  - list.push(x)\n${body("include /part/empty.pug\n+add('a')\np= list.length\n")}`,
				'__assets/htdocs/sorted.pug': `include /mixin/sorted.pug\n${body('- var list = [2, 1]\n+sorted\n')}`,
			};

			describe('the variables of a file of mixins', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('constant-pages', CONSTANT_PAGES));
				}, 60_000);

				test.each([
					['twice', {}, '<p>2</p>'],
					['after', {}, '<p>1</p><p>2</p>'],
					['nested', {}, '<p>3</p>'],
					['table', {}, '<b>a</b><p>a1</p>'],
					['same', {}, '<p>1</p><b>1</b>'],
					['before', {}, '<p>1</p><p>1</p>'],
					['given', {}, '<p>2</p><p>1</p>'],
					['adding', {}, '<p>0</p><p>1</p>'],
					['filling', {}, '<p>1</p>'],
					['sorted', {}, '<p>1,2</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			const FIDELITY_PAGES: Record<string, string> = {
				'__assets/_libs/part/put.pug': `- var T = 'v'\n`,
				'__assets/_libs/part/give.pug': `- t = 'b'\n`,
				'__assets/_libs/part/who.pug': `p= site\n`,
				'__assets/_libs/part/meta.pug': `p= meta\n`,
				'__assets/_libs/part/count.pug': `- var n = 0\np= n++\np= n\n`,
				'__assets/_libs/part/alias.pug': `- var o = []\n- var b = o\n- b.push('x')\np= b.length\n`,
				'__assets/_libs/layouts/reads.pug': `mixin g\n  p= t\nhtml\n  body\n    block content\n`,
				'__assets/_libs/layouts/held.pug': `- var T = 'lit'\nhtml\n  body\n    block content\n`,
				'__assets/_libs/layouts/quiet.pug': `block vars\n  //- none\nhtml\n  body\n    block content\n`,
				'__assets/htdocs/commented.pug': body(
					`script\n  //- note\n  | run();\nscript\n  // init\n  | go();\n`,
				),
				'__assets/htdocs/note.pug': body(`textarea\n  //- note\n  | t\n`),
				'__assets/htdocs/parted.pug': body(
					`script\n  | // a\n  //- note\n  | b();\ntextarea\n  | a\n  //-\n    note\n  | b\nif k\n  p a\n//- note\nelse\n  p b\n`,
				),
				// The content of an element that is read as text.
				'__assets/_libs/mixin/text.pug': `mixin run(v)\n  | var q = "#{v}";\nmixin wrap\n  script\n    block\nmixin hand\n  +wrap\n    block\nmixin field\n  textarea\n    block\n`,
				'__assets/_libs/mixin/passing.pug': `mixin show\n  p= current\nmixin nav(id)\n  - current = id\n  +show\n`,
				'__assets/_libs/part/run.pug': `| a = "1";\n| b = '2';\n`,
				'__assets/_libs/layouts/styled.pug': `html\n  body\n    style\n      block css\n    block content\n`,
				'__assets/htdocs/scripted.pug': body(
					`include /mixin/text.pug\nscript\n  +run("it's")\nscript\n  include /part/run.pug\n+wrap\n  | x = "1";\n+hand\n  | y = '2';\n`,
				),
				'__assets/htdocs/titled.pug': body(
					`- var v = '<a>'\ntitle #{v} | Site\ntitle.\n  a\n  b\ntitle\n  if k\n    | A\n  else\n    | B\ntitle!= v\n`,
				),
				'__assets/htdocs/fields.pug': body(
					`include /mixin/text.pug\n- var v = '<a>'\ntextarea\n  | a\n  | #{v}\n  if v\n    | c\n+field\n  | a\n  | b\n`,
				),
				'__assets/htdocs/tagname.pug': body(
					`#{'script'}= "'"\n#{'style'}.\n  a > b {}\n`,
				),
				'__assets/htdocs/slotted.pug': `extends /layouts/styled.pug\nblock css\n  | a > b { content: "x" }\nblock content\n  p c\n`,
				'__assets/htdocs/marked.pug': body(
					`- var v = "'"\n| <script>\n| var a = "1";\n= v\n| </script>\n`,
				),
				'__assets/htdocs/tagged.pug': body(
					`script(type='text/x-template')\n  p it's\n    b= v\n`,
				),
				'__assets/htdocs/styled.pug': body(
					`- var v = 'red'\np(style={ color: v, margin: 0 })\np(style='color:' + v)\np(style=null)\np(style=false)\np(style=k && { color: v })\n`,
				),
				'__assets/htdocs/shown.pug': body(
					`p= true\np= [1, 2]\np= !k\np= k && 'x'\np= k === 1 && 'x'\np= k ? [1, 2] : 'none'\np= [1, 2].map((n) => n * 2)\np #{'a b'.split(' ')}\n`,
				),
				'__assets/htdocs/unclassed.pug': body(`p(class='')\np(class='' id='a')\n`),
				'__assets/htdocs/between.pug': body(
					`mixin w\n  block\n+w\n  p= x\n- var x = 'b'\np= x\n`,
				),
				'__assets/htdocs/passed.pug': body(
					`include /mixin/passing.pug\n+nav('a')\n+nav('b')\n`,
				),
				'__assets/htdocs/named.pug': body(
					`mixin box(site)\n  include /part/who.pug\n+box('mine')\n`,
				),
				'__assets/htdocs/deeper.pug': body(
					`mixin box(page)\n  mixin inner\n    p= page\n  +inner\n+box('mine')\n`,
				),
				'__assets/htdocs/ofmeta.pug': body(`- var meta = 'm'\ninclude /part/meta.pug\n`),
				'__assets/htdocs/again.pug': body(
					`mixin m\n  - var x = 'a'\n  p= x\n  - var x = 'b'\n  p= x\n+m\n`,
				),
				'__assets/htdocs/before.pug': body(
					`mixin m\n  p= x\n  - var x = 'b'\n  p= x\n+m\n`,
				),
				'__assets/htdocs/noinit.pug': body(`p= title\n- var title\n`),
				'__assets/htdocs/otherwise.pug': body(
					`- var o = 'o'\neach x in list\n  p= x\nelse\n  - var o = 'e'\n  p= o\np= o\n`,
				),
				'__assets/htdocs/spaces.pug': body(`- var a = 'x'\np #{a} #{a}\np a #{a} b\n`),
				'__assets/htdocs/listed.pug': body(
					`- var v = 'red'\np(class=['x', 'y'])\np(class={ a: true, b: false })\np(class=['x', v])\n`,
				),
				'__assets/htdocs/jsondata.pug': body(`div(data-j={ a: 1 })\n`),
				'__assets/htdocs/filled.pug': body(
					`- var v = 'a<b'\ntextarea!= v\ntextarea= v\n`,
				),
				'__assets/htdocs/boxed.pug': body(
					`mixin box\n  div\n    block\n- var T = 'a'\n+box\n  include /part/put.pug\np= T\n`,
				),
				'__assets/htdocs/looped.pug': body(
					`- var t = 'a'\neach x in [1]\n  include /part/give.pug\np= t\n`,
				),
				'__assets/htdocs/shadow.pug': body(
					`mixin m(T)\n  include /part/put.pug\n  p= T\n+m('a')\n`,
				),
				'__assets/htdocs/counting.pug': body(`include /part/count.pug\n`),
				'__assets/htdocs/aliasing.pug': body(`include /part/alias.pug\n`),
				'__assets/htdocs/redone.pug': body(
					`- var X = 'a'\nmixin m\n  p= X\n- [X] = ['b']\n+m\n`,
				),
				'__assets/htdocs/mapped.pug': body(
					`- const L = ['a']\n- const K = L.map((x) => x)\nmixin m\n  p= K[0]\n+m\n`,
				),
				'__assets/htdocs/classed.pug': body(`mixin foo\n  p t\n+foo()(class='c')\n`),
				'__assets/htdocs/fromlayout.pug': `extends /layouts/reads.pug\nblock content\n  - t = 'x'\n  +g\n`,
				'__assets/htdocs/held.pug': `extends /layouts/held.pug\nblock content\n  p= T\n`,
				'__assets/htdocs/quiet.pug': `extends /layouts/quiet.pug\nblock vars\n  - var t = 'p'\nblock content\n  p= t\n`,
			};

			describe('text, code and includes read as Pug reads them', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('fidelity-pages', FIDELITY_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['commented', {}, `<script>run();</script><script><!-- init-->go();</script>`],
					['note', {}, `<textarea>t</textarea>`],
					['parted', {}, `<script>// a\nb();</script><textarea>a\nb</textarea><p>b</p>`],
					[
						'scripted',
						{},
						`<script>var q = "it's";</script><script>a = "1";\nb = '2';</script><script>x = "1";</script><script>y = '2';</script>`,
					],
					[
						'titled',
						{},
						`<title>&lt;a&gt; | Site</title><title>a\nb</title><title>B</title><title><a></title>`,
					],
					['fields', {}, `<textarea>a\n&lt;a&gt;c</textarea><textarea>a\nb</textarea>`],
					['tagname', {}, `<script>'</script><style>a > b {}</style>`],
					['slotted', {}, `<style>a > b { content: "x" }</style><p>c</p>`],
					['marked', {}, `<script>\nvar a = "1";'</script>`],
					[
						'tagged',
						{ v: '"' },
						`<script type="text/x-template"><p>it's<b>&quot;</b></p></script>`,
					],
					[
						'styled',
						{},
						`<p style="color:red;margin:0;"></p><p style="color:red"></p><p></p><p></p><p></p>`,
					],
					[
						'shown',
						{},
						`<p>true</p><p>1,2</p><p>true</p><p></p><p>false</p><p>none</p><p>2,4</p><p>a,b</p>`,
					],
					['unclassed', {}, `<p></p><p id="a"></p>`],
					['between', { x: 'P' }, `<p>P</p><p>b</p>`],
					['passed', {}, `<p>a</p><p>b</p>`],
					['named', {}, `<p>mine</p>`],
					['deeper', {}, `<p>mine</p>`],
					['ofmeta', {}, `<p>m</p>`],
					['again', {}, `<p>a</p><p>b</p>`],
					['before', {}, `<p></p><p>b</p>`],
					['noinit', { title: 'P' }, `<p>P</p>`],
					['otherwise', { list: [1] }, `<p>1</p><p>o</p>`],
					['otherwise', { list: [] }, `<p>e</p><p>o</p>`],
					['spaces', {}, `<p>x x</p><p>a x b</p>`],
					['listed', {}, `<p class="x y"></p><p class="a"></p><p class="x red"></p>`],
					['jsondata', {}, `<div data-j="{&quot;a&quot;:1}"></div>`],
					['filled', {}, `<textarea>a<b</textarea><textarea>a&lt;b</textarea>`],
					['boxed', {}, `<div></div><p>a</p>`],
					['looped', {}, `<p>b</p>`],
					['shadow', {}, `<p>v</p>`],
					['counting', {}, `<p>0</p><p>1</p>`],
					['aliasing', {}, `<p>1</p>`],
					['redone', {}, `<p>b</p>`],
					['mapped', {}, `<p>a</p>`],
					['classed', {}, `<p>t</p>`],
					['fromlayout', {}, `<p>x</p>`],
					['held', {}, `<p>lit</p>`],
					['quiet', {}, `<p>p</p>`],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			const ORDER_PAGES: Record<string, string> = {
				'__assets/htdocs/branches.pug': body(
					`if k\n  - var m = 'a'\nelse if j\n  - var m = 'b'\nelse\n  - var m = 'c'\np= m\n`,
				),
				'__assets/htdocs/apart.pug': body(
					`p= m\nif k\n  - var m = 'a'\nif !k\n  - var m = 'b'\np= m\n`,
				),
				'__assets/htdocs/whens.pug': body(
					`case k\n  when 1\n    - var m = 'a'\n  default\n    - var m = 'b'\np= m\n`,
				),
				'__assets/htdocs/inmixin.pug': body(
					`mixin g(a)\n  if a\n    - var c = 'x'\n  else\n    - var c = 'y'\n  p(class=c)= c\n+g(true)\n+g(false)\n`,
				),
				'__assets/htdocs/turns.pug': body(
					`each x in [1, 2]\n  if x == 1\n    - var m = 'o'\n  else\n    - var m = 'e'\n  p= m\n`,
				),
				'__assets/htdocs/after.pug': body(
					`- var x = 1\np= x\n- x = 2\np= x\n- var y = x + 1\n- var z = y + 1\np= y + z\n`,
				),
				'__assets/htdocs/afterif.pug': body(
					`- var x = 1\nif k\n  - x = 2\n- var y = x\np= y\n`,
				),
				'__assets/htdocs/bymethod.pug': body(
					`- var l = []\n- l.push('a')\n- var n = l.length\np= n\n`,
				),
				'__assets/htdocs/byfunction.pug': body(
					`- var x = 1\n- var up = function () { x = 5; return 1 }\np= x\n- var r = up()\np= x + r\n`,
				),
				'__assets/htdocs/unread.pug': body(
					`- var x = 1\n- x = 2\n- var y = x\np= x\ndiv\n  - var u = title\n  p a\n`,
				),
				// Another type than that of the first value.
				'__assets/htdocs/retyped.pug': body(
					`- var x = 1\n- x = 'a'\n- var o = { a: 1 }\n- const l = ['a']\n- l.push(1)\nif k\n  - o = null\np= x + l.join()\np= o ? 'y' : 'n'\n`,
				),
				'__assets/htdocs/passed.pug': body(
					`- var a = title\n- title = 'x'\np= a\np= title\n`,
				),
				'__assets/htdocs/defaults.pug': body(
					`- var { q = title } = {}\n- var f = (z = title) => z\np= q + f()\n`,
				),
			};

			describe('the declarations of a page run in the order of Pug', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('order-pages', ORDER_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['branches', { k: 1 }, '<p>a</p>'],
					['branches', { j: 1 }, '<p>b</p>'],
					['branches', {}, '<p>c</p>'],
					['apart', { m: 'P', k: 1 }, '<p>P</p><p>a</p>'],
					['apart', { m: 'P' }, '<p>P</p><p>b</p>'],
					['whens', { k: 1 }, '<p>a</p>'],
					['whens', {}, '<p>b</p>'],
					['inmixin', {}, '<p class="x">x</p><p class="y">y</p>'],
					['turns', {}, '<p>o</p><p>e</p>'],
					['after', {}, '<p>1</p><p>2</p><p>7</p>'],
					['afterif', { k: 1 }, '<p>2</p>'],
					['afterif', {}, '<p>1</p>'],
					['bymethod', {}, '<p>1</p>'],
					['byfunction', {}, '<p>1</p><p>6</p>'],
					['unread', { title: 'T' }, '<p>2</p><div><p>a</p></div>'],
					['retyped', { k: 1 }, '<p>aa,1</p><p>n</p>'],
					['retyped', {}, '<p>aa,1</p><p>y</p>'],
					['passed', { title: 'T' }, '<p>T</p><p>x</p>'],
					['defaults', { title: 'T' }, '<p>TT</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			const ATTRIBUTE_PAGES: Record<string, string> = {
				'__assets/htdocs/escapes.pug': body(
					String.raw`p(title="a\nb" id="\u0041" class="c\\d") x` + '\n',
				),
				'__assets/htdocs/raw.pug': body(
					`a(href!="/?a=1&amp;b=2" title!=v class!=c) x\na(style!=s onclick!="f(&quot;x&quot;)") y\n`,
				),
				'__assets/htdocs/json.pug': body(
					`- var o = { a: { b: 1 } }\ni(data-o=o data-a=o.a data-v=v data-c=(v ? [v] : 'n')) x\n`,
				),
				// The type of these attributes is a string.
				'__assets/htdocs/numbers.pug': body(
					`- var n = 1\n- const l = [1]\np(title=n id=l.length lang=n + 1) x\na(href=n ? 2 : 'a') y\ninput(size=n checked=!v)\n`,
				),
				'__assets/htdocs/booleans.pug': body(
					`p(title=v == 1 id=!v) x\na(href=v == 1) y\n`,
				),
				'__assets/htdocs/none.pug': body(
					`mixin inner\n  p= attributes.id\nmixin link(href, name)\n  a(class!=attributes.class href=href)= name\n  +inner\n+link('/foo', 'foo')\n`,
				),
			};

			describe('the values of attributes', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('attribute-pages', ATTRIBUTE_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['escapes', {}, '<p class="c\\d" title="a\nb" id="A">x</p>'],
					[
						'raw',
						{ v: 'a &lt; b', c: ['d', 'e'], s: 'color:red' },
						'<a class="d e" href="/?a=1&amp;b=2" title="a &lt; b">x</a><a style="color:red" onclick="f(&quot;x&quot;)">y</a>',
					],
					['raw', {}, '<a href="/?a=1&amp;b=2">x</a><a onclick="f(&quot;x&quot;)">y</a>'],
					[
						'json',
						{ v: 1 },
						'<i data-o="{&quot;a&quot;:{&quot;b&quot;:1}}" data-a="{&quot;b&quot;:1}" data-v="1" data-c="[1]">x</i>',
					],
					[
						'json',
						{ v: false },
						'<i data-o="{&quot;a&quot;:{&quot;b&quot;:1}}" data-a="{&quot;b&quot;:1}" data-c="n">x</i>',
					],
					[
						'numbers',
						{ v: 1 },
						'<p title="1" id="1" lang="2">x</p><a href="2">y</a><input size="1"/>',
					],
					['booleans', { v: 2 }, '<p>x</p><a>y</a>'],
					['none', {}, '<a href="/foo">foo</a><p></p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('writes a true as an empty attribute, as Pug does in a page with a doctype', () => {
					const render = load(output, 'booleans');
					expect(render({ v: 1 })).toContain('<p title="">x</p><a href="">y</a>');
					expect(load(output, 'numbers')({})).toContain('size="1" checked=""');
				});

				test('escapes again what a browser reads for an attribute that Pug does not escape', () => {
					// Pug writes `&b=2` and `&copy;` as they are: a browser reads the same value.
					const { output: raw } = convertProject('attribute-raw', {
						'__assets/htdocs/index.pug': body(
							`a(href!="/?a=1&b=2" title!="&copy; &#169; &#xA9;") x\na(href!=v) y\n`,
						),
					});
					const render = load(raw, 'index');
					expect(render({ v: '/?a=1&copy=2' })).toContain(
						'<a href="/?a=1&amp;b=2" title="© © ©">x</a><a href="/?a=1&amp;copy=2">y</a>',
					);
					expect(() => render({ v: 'a "b"' })).toThrow(
						'" in an attribute that is not escaped (!=): a "b"',
					);
					expect(() => render({ v: '&hellip;' })).toThrow('&hellip; in an attribute');
				}, 60_000);

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);
			});

			const PART_PAGES: Record<string, string> = {
				'__assets/_libs/mixin/pre.pug': `mixin w\n  pre\n    block\nmixin v\n  +w\n    block\n`,
				'__assets/_libs/mixin/card.pug': `mixin card\n  p c\n`,
				'__assets/_libs/layouts/pre.pug': `html\n  body\n    pre\n      block content\n`,
				'__assets/htdocs/keys.pug': body(
					`mixin m({ html = 'd', props = html + 'e', o: { _raw = 'f' } })\n  p= html + props + _raw\n+m({ html: 'x', o: {} })\n+m({ o: { _raw: 'y' } })\n`,
				),
				'__assets/htdocs/names.pug': body(
					`mixin m(_vars, _entries, _data)\n  each v, k in _entries\n    b= k + v\n  else\n    i none\n  p= _vars + _data + title\n+m('x', { a: 1 }, 'y')\n`,
				),
				'__assets/htdocs/defaults.pug': body(
					`mixin m(a = [1, 2].map(q => q + 1).join(), { b = [title].map(q => q + title).join() } = {})\n  p= a + b\n+m\n+m('x', { b: 'y' })\n`,
				),
				'__assets/htdocs/inpre.pug': body(
					`include /mixin/pre.pug\n+w\n  | a\n  |   b\n  code c\n+v\n  | a\n  |   b\n`,
				),
				'__assets/htdocs/preslot.pug': `extends /layouts/pre.pug\nblock content\n  | a\n  |   b\n`,
				'__assets/htdocs/loops.pug': `mixin show\n  | #{x};\n${body(`script\n  each x in [1, 2]\n    +show\n`)}`,
				'__assets/htdocs/uncalled.pug': body(
					`include /mixin/card.pug\ndiv\n  mixin un(c)\n    p(class=c style=c data-c=c title!=c) a\n    p!= c\n    +card\np Card\n`,
				),
			};

			describe('the parameters and the blocks of mixins', () => {
				let output: string;
				beforeAll(() => {
					({ output } = convertProject('part-pages', PART_PAGES));
				}, 60_000);

				test.each<[string, Record<string, unknown>, string]>([
					['keys', {}, '<p>xxef</p><p>ddey</p>'],
					['names', { title: 'T' }, '<b>a1</b><p>xyT</p>'],
					['defaults', { title: 'T' }, '<p>2,3TT</p><p>xy</p>'],
					['inpre', {}, '<pre>a\n  b<code>c</code></pre><pre>a\n  b</pre>'],
					['preslot', {}, '<pre>a\n  b</pre>'],
					['loops', { x: 'P' }, '<script>P;P;</script>'],
					['uncalled', {}, '<div></div><p>Card</p>'],
				])('renders %s as Pug does with %o', (name, props, html) => {
					expect(load(output, name)(props)).toBe(`<html><body>${html}</body></html>`);
				});

				test('passes the type check of the strictest configuration', () => {
					expect(typeErrorsOf(output)).toBe('');
				}, 120_000);

				test('does not refuse the include of a mixin that nothing calls', () => {
					const { said } = convertProject('uncalled-include', {
						'__assets/_libs/note.txt': 'T',
						'__assets/htdocs/index.pug': body(
							`div\n  mixin un\n    include /note.txt\np b\n`,
						),
					});
					expect(said).not.toContain('refused:');
				}, 60_000);
			});

			const IF_Q = `if k\n  ${Q}`;
			const outOfIf = (name: string) =>
				`${name} is declared inside an if, a case or a tag and read outside of it`;
			// A page, and the file that a message names.
			const page = (code: string, files: Record<string, string> = {}) => ({
				...files,
				'__assets/htdocs/index.pug': code,
			});
			// A page that extends a layout with this body, and writes this block.
			const ofLayout = (
				layout: string,
				block: string,
				files: Record<string, string> = {},
			) =>
				page(child('base', block), {
					...files,
					'__assets/_libs/layouts/base.pug': layout,
				});
			const IN_BODY = (code: string) =>
				`html\n  body\n    block content\n${code.replaceAll(/^(?=.)/gm, '    ')}`;
			const DECLARES = (code: string) => `block content\n  ${code}\n`;
			const readsBlock = (name: string) =>
				`the layout reads ${name}, which a block of the page declares`;
			const cannotPass = (name: string) => `reads ${name}, which the layout`;

			test.each<[string, Record<string, string>, string]>([
				['q += after an if', page(body(`${IF_Q}- q += 1\np x\n`)), outOfIf('q')],
				[
					'a declaration that reads',
					page(body(`${IF_Q}- var r = q\np= r\n`)),
					outOfIf('q'),
				],
				[
					'a statement that reads',
					page(body(`${IF_Q}- for (const v of [q]) {}\np x\n`)),
					outOfIf('q'),
				],
				[
					'a function of an if',
					page(body('if k\n  - function f() { return 1 }\n  p= f()\np= f()\n')),
					outOfIf('f'),
				],
				[
					'the loop is left',
					page(body(`${IF_Q}each q in [2]\n  p= q\np= q\n`)),
					outOfIf('q'),
				],
				[
					'an include of an include reads',
					page(body(`${IF_Q}include /component/a.pug\n`), {
						'__assets/_libs/component/a.pug': 'include /component/b.pug\n',
						'__assets/_libs/component/b.pug': 'p= q\n',
					}),
					outOfIf('q'),
				],
				[
					'a mixin of a mixin reads',
					page(`mixin g\n  +h\nmixin h\n  p= q\n${body(`${IF_Q}+g\n`)}`),
					outOfIf('q'),
				],
				[
					'a mixin called inside of an include reads',
					page(body(`${IF_Q}include /mixin/h.pug\n`), {
						'__assets/_libs/mixin/h.pug': 'mixin h\n  p= q\n+h\n',
					}),
					outOfIf('q'),
				],
				[
					'a mixin of an included file that extends reads a name of the file',
					page(body('include /component/e.pug\n+g\n'), {
						'__assets/_libs/layouts/base.pug': `block vars\n${SLOT}`,
						'__assets/_libs/component/e.pug':
							"extends /layouts/base.pug\nmixin g\n  p= t\nblock vars\n  - var t = 'x'\nblock content\n  p c\n",
					}),
					'reads t, which its file declares',
				],
				[
					'a mixin of the layout of an included file reads a name of the layout',
					page(body('include /component/e.pug\n+g\n'), {
						'__assets/_libs/layouts/base.pug': `- var t = x\nmixin g\n  p= t\n${SLOT}`,
						'__assets/_libs/component/e.pug':
							'extends /layouts/base.pug\nblock content\n  p c\n',
					}),
					cannotPass('t'),
				],
				[
					'a test of the layout',
					ofLayout(IN_BODY('if t\n  p y\n'), DECLARES('- var t = 1')),
					readsBlock('t'),
				],
				[
					'an argument of the layout',
					ofLayout(`mixin m(a)\n  p= a\n${IN_BODY('+m(t)\n')}`, DECLARES('- var t = 1')),
					readsBlock('t'),
				],
				[
					'an attribute of the layout',
					ofLayout(IN_BODY('div(class=t)\n'), DECLARES('- var t = 1')),
					readsBlock('t'),
				],
				[
					'an attribute around a block',
					ofLayout(IN_BODY('div(class=t)\n  block other\n'), DECLARES('- var t = 1')),
					readsBlock('t'),
				],
				[
					'a statement of the layout',
					ofLayout(IN_BODY('- if (t) {}\n'), DECLARES('- var t = 1')),
					readsBlock('t'),
				],
				[
					'an assignment of the block',
					ofLayout(IN_BODY('p= t\n'), DECLARES('- t = 1')),
					readsBlock('t'),
				],
				[
					'a function of the block',
					ofLayout(IN_BODY('p= f()\n'), DECLARES('- function f() { return 1 }')),
					readsBlock('f'),
				],
				[
					'a layout between',
					ofLayout(
						'extends /layouts/root.pug\nblock side\n  p= t\n',
						'block content\n  - var t = 1\n  p x\n',
						{
							'__assets/_libs/layouts/root.pug':
								'html\n  body\n    block content\n    block side\n      p d\n',
						},
					),
					readsBlock('t'),
				],
				[
					'a file that a block includes',
					ofLayout(IN_BODY('p= t\n'), DECLARES('include /component/v.pug'), {
						'__assets/_libs/component/v.pug': '- var t = 1\np= t\n',
					}),
					readsBlock('t'),
				],
				[
					'a name changes with ++',
					ofLayout(`- var t = 0\n- t++\nmixin a\n  p= t\n${SLOT}`, DECLARES('+a')),
					cannotPass('t'),
				],
				[
					'a name is declared again',
					ofLayout(
						`- var t = 'a'\n- var t = 'b'\nmixin a\n  p= t\n${SLOT}`,
						DECLARES('+a'),
					),
					cannotPass('t'),
				],
				[
					'a property is assigned',
					ofLayout(
						`- var t = { a: 1 }\n- t.a = 2\nmixin a\n  p= t.a\n${SLOT}`,
						DECLARES('+a'),
					),
					cannotPass('t'),
				],
				[
					'a property is deleted',
					ofLayout(
						`- var t = { a: 1 }\n- delete t.a\nmixin a\n  p= t.a\n${SLOT}`,
						DECLARES('+a'),
					),
					cannotPass('t'),
				],
				[
					'what a mixin renders reads',
					ofLayout(
						`- var t = x\nmixin a\n  +b\nmixin b\n  p= t\n${SLOT}`,
						DECLARES('+a'),
					),
					cannotPass('t'),
				],
				[
					'the layout of the layout declares',
					ofLayout('extends /layouts/root.pug\n', DECLARES('+a'), {
						'__assets/_libs/layouts/root.pug': `- var t = x\nmixin a\n  p= t\n${SLOT}`,
					}),
					cannotPass('t'),
				],
				[
					'a file that the layout includes declares',
					ofLayout(
						`include /component/v.pug\nhtml\n  body\n    mixin g\n      p= t\n    block content\n`,
						DECLARES('+g'),
						{ '__assets/_libs/component/v.pug': '- var t = 1\n' },
					),
					cannotPass('t'),
				],
				[
					'a mixin around declares',
					ofLayout(
						`mixin o\n  - var v = 1\n  mixin g\n    p= v\n${SLOT}`,
						DECLARES('+g'),
					),
					cannotPass('v'),
				],
				[
					'a variable hides a mixin that is imported',
					page(body("include /mixin/n.pug\neach Item in ['a']\n  +item\n"), {
						'__assets/_libs/mixin/n.pug': 'mixin item\n  p i\n',
					}),
					'the variable Item takes the name of a component',
				],
				[
					'an include of an include has the name of an own mixin',
					page(`mixin g\n  p own\ninclude /mixin/a.pug\n${body('+g\n')}`, {
						'__assets/_libs/mixin/a.pug': 'include /mixin/m.pug\n',
						'__assets/_libs/mixin/m.pug': 'mixin g\n  p inc\n',
					}),
					'the mixin g is defined before an include that has one of the same name',
				],
				[
					'a default writes a variable',
					page(`mixin g(a = n++)\n  p x\n${body('- var n = 0\n+g\np= n\n')}`),
					'the default of a parameter assigns to n',
				],
				[
					'a default of a pattern runs and nothing reads it',
					page(`mixin g({ a = String(1) })\n  p y\n${body('+g({})\n')}`),
					'nothing reads a, and the default of the pattern may do something',
				],
				[
					'a mixin inside reads a parameter and calls a mixin that does not see it',
					page(`include /mixin/a.pug\n${body("+box('b')\n")}`, {
						'__assets/_libs/mixin/a.pug':
							'mixin leaf\n  p= label\nmixin box(label)\n  mixin show\n    p= label\n    +leaf\n  +show\n',
					}),
					'label is a variable of a mixin, and a mixin that does not see it reads one of the same name',
				],
				[
					'an included file that extends a layout reads its own block vars',
					page(
						child(
							'base',
							"block vars\n  - var t = 'page'\nblock content\n  include /e.pug\n  +eg\n",
						),
						{
							'__assets/_libs/layouts/base.pug': `block vars\n${SLOT}`,
							'__assets/_libs/e.pug':
								"extends /layouts/base.pug\nmixin eg\n  p= t\nblock vars\n  - var t = 'e'\nblock content\n  p c\n",
						},
					),
					'the mixin eg of __assets/_libs/e.pug reads t',
				],
				[
					'a mixin calls one that an include gave before its definition',
					page(`include /mixin/m.pug\nmixin h\n  +g\n${body('+h\n')}mixin g\n  p own\n`, {
						'__assets/_libs/mixin/m.pug': 'mixin g\n  p inc\n',
					}),
					'the mixin g is called before its definition and after an include',
				],
				[
					'a file that an included one includes adds to its variable',
					page(body('include /part/v.pug\np= n\n'), {
						'__assets/_libs/part/v.pug': '- var n = 1\ninclude /part/w.pug\n',
						'__assets/_libs/part/w.pug': '- n++\n',
					}),
					'n is declared by an included file',
				],
				[
					'a file that an included one includes adds to its list',
					page(body('include /part/v.pug\np= l.length\n'), {
						'__assets/_libs/part/v.pug': '- var l = []\ninclude /part/w.pug\n',
						'__assets/_libs/part/w.pug': "- l.push('x')\n",
					}),
					'l is declared by an included file',
				],
				[
					'a condition of an included file includes what declares a variable',
					page(body('include /part/v.pug\np= w\n'), {
						'__assets/_libs/part/v.pug': 'if k\n  include /part/w.pug\n',
						'__assets/_libs/part/w.pug': '- var w = 1\n',
					}),
					'w is declared by an included file',
				],
				[
					'a script has something else in it',
					page(body(`script\n  - var q = 'q'\n  | q;\n`)),
					`has something else in it`,
				],
				[
					'a script has a tag with an attribute',
					page(body(`script(type='text/x-template')\n  p(class='a') b\n`)),
					`has something else in it`,
				],
				[
					'a mixin that a script calls writes a tag with an attribute',
					page(body(`include /mixin/m.pug\nscript\n  +g\n`), {
						'__assets/_libs/mixin/m.pug': `mixin g\n  p(class='a') b\n`,
					}),
					`has something else in it`,
				],
				[
					'a parameter of a mixin is named attributes',
					page(body(`mixin m(attributes)\n  p= attributes\n+m('x')\n`)),
					'a mixin has a parameter named attributes',
				],
				[
					'a turn of a loop may read what the turn before declared in a branch',
					page(
						body(
							`each x in [1, 2]\n  if x == 1\n    - var m = 'o'\n  else if x == 3\n    - var m = 'e'\n  p= m\n`,
						),
					),
					'm is declared in more than one branch',
				],
				[
					'a pattern declares a name in more than one branch',
					page(
						body(
							`if k\n  - var { m } = { m: 1 }\nelse\n  - var { m } = { m: 2 }\np= m\n`,
						),
					),
					'm is declared in more than one branch',
				],
				[
					'an attribute that is not escaped has a quote',
					page(body(`a(title!='a "b"') x\n`)),
					'" in an attribute that is not escaped (!=)',
				],
				[
					'an attribute that is not escaped has an entity that is not known',
					page(body(`a(title!="&hellip;") x\n`)),
					'&hellip; in an attribute that is not escaped (!=)',
				],
				[
					'an attribute that is not escaped has an entity without its end',
					page(body(`a(title!="a &copy b") x\n`)),
					'&copy in an attribute that is not escaped (!=)',
				],
				[
					'a variable takes the name of the helper of an attribute',
					page(body(`- var _raw = '/x'\na(href!=_raw) x\n`)),
					'rename _raw',
				],
				[
					'a mixin of the layout writes a variable that a block reads',
					ofLayout(`mixin g\n  - x = 'set'\n${SLOT}`, `block content\n  +g\n  p= x\n`),
					'the mixin g changes x, which is outside of it and is read again',
				],
				[
					'a mixin of an included file writes a variable that the page reads',
					page(`- var n = 0\ninclude /mixin/m.pug\n${body('+g\np= n\n')}`, {
						'__assets/_libs/mixin/m.pug': `mixin g\n  - n++\n`,
					}),
					'the mixin g changes n, which is outside of it and is read again',
				],
				[
					'a file of mixins changes a list that a mixin of it reads',
					page(`include /mixin/k.pug\n${body(`+show\n`)}`, {
						'__assets/_libs/mixin/k.pug': `- const n = ['a']\n- n.push('b')\nmixin show\n  p= n\n`,
					}),
					'reads n, which an included file declares or changes and the component cannot get',
				],
				[
					'a file of mixins sets a variable that a mixin of it reads to a value of the page',
					page(`include /mixin/k.pug\n${body(`+show\n`)}`, {
						'__assets/_libs/mixin/k.pug': `- var n = 1\n- n = title\nmixin show\n  p= n\n`,
					}),
					'reads n, which an included file declares or changes and the component cannot get',
				],
				[
					'a file of mixins sets a variable that a mixin of it reads in a condition',
					page(`include /mixin/k.pug\n${body(`+show\n`)}`, {
						'__assets/_libs/mixin/k.pug': `- var n = 1\nif title\n  - n = 2\nmixin show\n  p= n\n`,
					}),
					'reads n, which an included file declares or changes and the component cannot get',
				],
				[
					'a constant of a file of mixins comes from a list that changes',
					page(`include /mixin/k.pug\n${body(`+show\n`)}`, {
						'__assets/_libs/mixin/k.pug': `- const L = ['a']\n- L.push('b')\n- const n = L.concat('c')\nmixin show\n  p= n\n`,
					}),
					'reads n, which an included file declares or changes and the component cannot get',
				],
				[
					'a page changes a list that a mixin of an included file reads',
					page(`include /mixin/k.pug\n${body(`- n.push('b')\n+show\n`)}`, {
						'__assets/_libs/mixin/k.pug': `- const n = ['a']\nmixin show\n  p= n\n`,
					}),
					'reads n, which __assets/htdocs/index.pug changes after __assets/_libs/mixin/k.pug declares it',
				],
				[
					'a page changes such a list under another name',
					page(`include /mixin/k.pug\n${body(`- var b = n\n- b.push('b')\n+show\n`)}`, {
						'__assets/_libs/mixin/k.pug': `- const n = ['a']\nmixin show\n  p= n\n`,
					}),
					'reads n, which __assets/htdocs/index.pug changes after __assets/_libs/mixin/k.pug declares it',
				],
				[
					'a page assigns to a variable that a mixin of an included file reads',
					page(`include /mixin/k.pug\n${body(`- n = 2\n+show\n`)}`, {
						'__assets/_libs/mixin/k.pug': `- var n = 1\nmixin show\n  p= n\n`,
					}),
					'reads n, which __assets/htdocs/index.pug changes after __assets/_libs/mixin/k.pug declares it',
				],
				[
					'a page assigns to a variable that a function of a file of mixins reads',
					page(`include /mixin/k.pug\n${body('- n = 2\n+show\n')}`, {
						'__assets/_libs/mixin/k.pug': `- var n = 1\n- function get() { return n }\nmixin show\n  p= get()\n`,
					}),
					'reads n, which __assets/htdocs/index.pug changes after __assets/_libs/mixin/k.pug declares it',
				],
				[
					'two files of mixins declare a variable with another value',
					page(`include /mixin/k.pug\ninclude /mixin/j.pug\n${body('+show\n')}`, {
						'__assets/_libs/mixin/k.pug': `- var n = 1\nmixin show\n  p= n\n`,
						'__assets/_libs/mixin/j.pug': `- var n = 2\nmixin other\n  p x\n`,
					}),
					'reads n, which __assets/_libs/mixin/j.pug changes after __assets/_libs/mixin/k.pug declares it',
				],
				[
					'a file changes a variable that a mixin of a file that it includes reads',
					page(`include /mixin/k.pug\n${body('+show\n')}`, {
						'__assets/_libs/mixin/k.pug': `include /mixin/j.pug\n- n = 2\n`,
						'__assets/_libs/mixin/j.pug': `- var n = 1\nmixin show\n  p= n\n`,
					}),
					'reads n, which __assets/_libs/mixin/k.pug changes after __assets/_libs/mixin/j.pug declares it',
				],
				[
					'a line of code reads a list that a mixin adds to',
					page(
						`mixin add(x)\n  - list.push(x)\n${body("- var list = []\n+add('a')\n- var n = list.length\np= n\n")}`,
					),
					'the mixin add changes list, which is outside of it and is read again',
				],
				[
					'a mixin adds to a list in the block of another one that reads it',
					page(
						`mixin add(x)\n  - list.push(x)\nmixin box\n  p= list.length\n  block\n${body("- var list = []\n+box\n  +add('a')\n")}`,
					),
					'the mixin add changes list, which is outside of it and is read again',
				],
				[
					'a mixin adds to a list at the top of its file',
					page(`include /mixin/k.pug\n${body('+add\n')}`, {
						'__assets/_libs/mixin/k.pug': `- const n = []\nmixin add\n  - n.push(1)\n  p= n.length\n`,
					}),
					'reads n, which a mixin of __assets/_libs/mixin/k.pug changes after',
				],
				[
					'a mixin counts its calls',
					page(`mixin g\n  - n++\n  p= n\n- var n = 0\n${body('+g\n+g\n')}`),
					'the mixin g changes n, which is outside of it and is read again',
				],
				[
					'a mixin writes a variable that another one reads',
					page(`mixin g\n  - n = 1\nmixin h\n  p= n\n${body('+g\n+h\n')}`),
					'the mixin g changes n, which is outside of it and is read again',
				],
				[
					'two blocks read a variable before they declare it, in another order than the layout has',
					ofLayout(
						`html\n  body\n    block side\n    block content\n`,
						`block content\n  p= x\n  - var x = 'b'\nblock side\n  p= x\n  - var x = 'a'\n`,
					),
					'in another block',
				],
				[
					'the layout reads what a value of a block assigns',
					ofLayout(IN_BODY('p= t\n'), `block content\n  p= t = 'x'\n`),
					readsBlock('t'),
				],
				[
					'a mixin reads a variable that is named props',
					page(body(`mixin g\n  p= props\n+g\n`)),
					`rename props`,
				],
				[
					'a page reads a variable that is named html',
					page(body(`p= html\np\n  | a\n  != 'b'\n`)),
					`rename html`,
				],
				[
					'a line of code has a block under it',
					page(body(`- var a = 1\n  p inside\n`)),
					`has a block under it`,
				],
				[
					'an include has a block under it',
					page(body(`include /part/a.pug\n  p inside\n`), {
						'__assets/_libs/part/a.pug': `p a\n`,
					}),
					`has a block under it`,
				],
				[
					'a function changes a list of an included file',
					page(body(`include /part/v.pug\np= list.length\n`), {
						'__assets/_libs/part/v.pug': `- var list = []\n- function add(l) { l.push('a') }\n- add(list)\n`,
					}),
					`list is declared by an included file`,
				],
				[
					'another name changes a list of an included file',
					page(body(`include /part/v.pug\np= a.length\n`), {
						'__assets/_libs/part/v.pug': `- var a = []\n- var b = a\n- b.push('x')\n`,
					}),
					`a is declared by an included file`,
				],
				[
					'a statement of an included file declares a variable',
					page(body(`include /part/v.pug\np= y\n`), {
						'__assets/_libs/part/v.pug': `- if (true) { var y = 'y' }\n`,
					}),
					`y is declared by an included file`,
				],
				[
					'a mixin that an included file calls writes its variable',
					page(body(`include /part/v.pug\np= n\n`), {
						'__assets/_libs/part/v.pug': `mixin init\n  - n = 2\n- var n = 1\n+init\n`,
					}),
					`n is declared by an included file`,
				],
				[
					'a loop reads a variable before the include that declares it',
					page(body(`each x in [1, 2]\n  p= T\n  include /part/v.pug\n`), {
						'__assets/_libs/part/v.pug': `- var T = 'v'\n`,
					}),
					`T is read in a loop before the include`,
				],
				[
					'a variable is taken apart after it is read',
					page(body(`p= a\n- var [a] = ['v']\n`)),
					`a is declared after it is read`,
				],
				[
					'a loop reads a variable of its own before declaring it',
					page(body(`each x in [1, 2]\n  p= y\n  - var y = x\n`)),
					`y is declared after it is read`,
				],
				[
					'a mixin reads a name that its loop binds',
					page(body(`mixin m(v)\n  each v in [v + '1']\n    p= v\n+m('a')\n`)),
					`reads the name that it binds`,
				],
				[
					'a mixin that is called with attributes reads them',
					page(body(`mixin foo\n  p= attributes.class\n+foo()(class='c')\n`)),
					`is called with attributes`,
				],
				[
					'a variable takes the name of a helper',
					page(body(`- var _eachOf = 1\np= _eachOf\n`)),
					`rename _eachOf`,
				],
				[
					'a variable is named props',
					page(body(`- var props = 1\np= props\n`)),
					`rename props`,
				],
				[
					'a variable takes the name of a component',
					page(body(`- const Item = 1\nmixin item\n  p i\n+item\np= Item\n`)),
					`Item`,
				],
				[
					'a function takes the name of a component',
					page(
						body(`- function Box() { return 'fn' }\ninclude /part/box.pug\np= Box()\n`),
						{
							'__assets/_libs/part/box.pug': `p b\n`,
						},
					),
					`takes the name of a component`,
				],
				[
					'a tag has a capital letter',
					page(body(`Script x\n`)),
					`starts with a capital letter`,
				],
				[
					'a block reads a variable that the layout computes',
					page(`extends /layouts/base.pug\nblock content\n  p= T\n`, {
						'__assets/_libs/layouts/base.pug': `- var T = k\nhtml\n  body\n    block content\n`,
					}),
					`T is declared by the layout`,
				],
				[
					'a default block of the layout declares what is read outside of it',
					page(`extends /layouts/base.pug\nblock content\n  p c\n`, {
						'__assets/_libs/layouts/base.pug': `html\n  body\n    block content\n      - var d = 'd'\n    p= d\n`,
					}),
					`a default block`,
				],
				[
					'a block reads what another block of the page declares',
					page(`extends /layouts/base.pug\nblock a\n  - var t = 'x'\nblock b\n  p= t\n`, {
						'__assets/_libs/layouts/base.pug': `html\n  body\n    block b\n    block a\n`,
					}),
					`in another block`,
				],
				[
					'block vars has a statement',
					page(
						`extends /layouts/base.pug\nblock vars\n  - title = 'p'\nblock content\n  p= title\n`,
						{
							'__assets/_libs/layouts/base.pug': `block vars\nhtml\n  body\n    block content\n`,
						},
					),
					`has code other than declarations`,
				],
				[
					'block vars of the layout has a statement',
					page(`extends /layouts/base.pug\nblock content\n  p= list\n`, {
						'__assets/_libs/layouts/base.pug': `block vars\n  - var list = []\n  - list.push('a')\nhtml\n  body\n    block content\n`,
					}),
					`has code other than declarations`,
				],
				[
					'a comma expression is written',
					page(body(`script !{'a', 'b'}\n`)),
					`a comma expression is written`,
				],
				[
					'a variable that an included file computes is read after it',
					page(body('include /part/v.pug\np= T\n'), {
						'__assets/_libs/part/v.pug': '- var T = k\n',
					}),
					'T is declared by an included file',
				],
				[
					'a loop hides a variable that a mixin called inside of it reads',
					page(
						`include /mixin/r.pug\n- var item = 'G'\n${body('each item in [1]\n  +row\np= item\n')}`,
						{
							'__assets/_libs/mixin/r.pug': 'mixin row\n  p= item\n',
						},
					),
					'item is a variable of a loop around a call',
				],
				[
					'a block comment has an interpolation',
					page(body('//\n  #{v}\n')),
					'a `//` comment has interpolation in its block',
				],
				[
					'a mixin of a page that extends takes its name',
					ofLayout(SLOT, 'mixin index\n  p i\nblock content\n  +index\n'),
					'the mixin index takes the name of a component of the file (Index)',
				],
			])('fails the run when %s', (name, files, message) => {
				const { status, said } = failedRun(
					`edge-stop-${name.replaceAll(/\W+/g, '-')}`,
					files,
				);
				expect(status).toBe(1);
				const reported = said
					.split('\n')
					.find((line) => line.startsWith('not converted: __assets/htdocs/index.pug: '));
				expect(reported).toContain(message);
			});

			test('fails every page of a layout that was not converted', () => {
				const { status, said } = failedRun('layout-failed', {
					'__assets/_libs/layouts/base.pug': `while x\n  p\n${SLOT}`,
					'__assets/htdocs/a.pug': child('base', 'block content\n  p a\n'),
					'__assets/htdocs/b.pug': child('base', 'block content\n  p b\n'),
				});
				expect(status).toBe(1);
				for (const name of ['a', 'b']) {
					expect(said).toContain(
						`not converted: __assets/htdocs/${name}.pug: unsupported pug node While`,
					);
				}
			});

			test('does not write a file whose second pass fails', () => {
				const { status } = failedRun('second-pass-failed', {
					'__assets/_libs/mixin/m.pug': 'mixin g\n  p x\nmixin g-pre\n  p y\n',
					'__assets/htdocs/index.pug': body('include /mixin/m.pug\npre\n  +g\n'),
				});
				expect(status).toBe(1);
				expect(
					existsSync(
						path.join(root, 'second-pass-failed-out/__assets/_libs/mixin/m.tsx'),
					),
				).toBe(false);
			});

			test('does not warn of the code of a page as that of a file of mixins', () => {
				const { said } = convertProject('page-constants', {
					'__assets/htdocs/index.pug': `- var t = title || 'x'\n${body('mixin g\n  p= t\n+g\n')}`,
				});
				expect(said).not.toContain('file of mixins');
			});

			test('writes the code of a default of block vars that only runs', () => {
				const { output, said } = convertProject('vars-effect', {
					'__assets/_libs/layouts/base.pug': `block vars\n  - var T = String(1)\n${SLOT}`,
					'__assets/htdocs/index.pug': child('base', 'block content\n  p x\n'),
				});
				const layout = readFileSync(
					path.join(output, '__assets/_libs/layouts/base.tsx'),
					'utf8',
				);
				expect(layout).toContain('String(1)');
				expect(said).toContain('nothing reads T, and its code may do something');
			});

			test('breaks the line before the end of a block comment with --pretty', () => {
				const { output } = convertProject(
					'comment-pretty',
					{ '__assets/htdocs/index.pug': body('//\n  blk\n') },
					['--pretty'],
				);
				const page = readFileSync(path.join(output, '__assets/htdocs/index.tsx'), 'utf8');
				expect(page).toContain(String.raw`<!--blk\n-->`);
			});

			test('does not export a mixin inside a tag of a layout that no page calls', () => {
				const { output } = convertProject('layout-inner-uncalled', {
					'__assets/_libs/layouts/inner.pug':
						"html\n  body\n    mixin g(n)\n      p= n\n    +g('z')\n    block content\n",
					'__assets/htdocs/index.pug': child('inner', 'block content\n  p x\n'),
				});
				const layout = readFileSync(
					path.join(output, '__assets/_libs/layouts/inner.tsx'),
					'utf8',
				);
				expect(layout).toContain('function G(');
				expect(layout).not.toContain('export function G(');
			});

			test.each([
				[
					'a page defines a mixin of the layout again',
					{
						'__assets/_libs/layouts/base.pug': `mixin g(n)\n  p parent\n${SLOT}`,
						'__assets/htdocs/index.pug': child('base', `mixin g(n)\n  p child\n${CALL}`),
					},
					'the mixin g is defined in __assets/htdocs/index.pug and in __assets/_libs/layouts/base.pug (Pug uses the one of the layout): write it by hand',
				],
				[
					'a page includes another mixin of the same name as one of the layout',
					{
						'__assets/_libs/mixin/m.pug': 'mixin g(n)\n  p inc\n',
						'__assets/_libs/layouts/base.pug': G + SLOT,
						'__assets/htdocs/index.pug': child('base', `include /mixin/m.pug\n${CALL}`),
					},
					'the mixin g is defined in __assets/_libs/mixin/m.pug and in __assets/_libs/layouts/base.pug (Pug uses the one of the layout): write it by hand',
				],
				[
					'the layout reads a value that only the page gives',
					{
						'__assets/_libs/layouts/base.pug': `- const T = k + 't'\nmixin g(n)\n  p= n + T\n${SLOT}`,
						'__assets/htdocs/index.pug': child('base', CALL),
					},
					'the mixin g of __assets/_libs/layouts/base.pug reads T, which the layout or a file that it includes declares and a page that extends it cannot pass: write it by hand',
				],
				[
					'the layout reads a default of block vars that the page does not give',
					{
						'__assets/_libs/layouts/base.pug': `block vars\n  - var T = 'base'\nmixin g(n)\n  p= n + T\n${SLOT}`,
						'__assets/htdocs/index.pug': child('base', CALL),
					},
					'the mixin g of __assets/_libs/layouts/base.pug reads T, which the layout or a file that it includes declares and a page that extends it cannot pass: write it by hand',
				],
				[
					'the page declares a constant of the layout again',
					{
						'__assets/_libs/layouts/base.pug': `- var T = 't'\nmixin g(n)\n  p= n + T\n${SLOT}`,
						'__assets/htdocs/index.pug': child(
							'base',
							"block content\n  - var T = 'c'\n  +g('a')\n",
						),
					},
					'the mixin g of __assets/_libs/layouts/base.pug reads T, which the page declares again (Pug reads the value of the page): write it by hand',
				],
				[
					'a loop around the call declares a name that the mixin of the layout reads',
					{
						'__assets/_libs/layouts/base.pug': `mixin g\n  p= item\n${SLOT}`,
						'__assets/htdocs/index.pug': child(
							'base',
							'block content\n  each item in [1]\n    +g\n',
						),
					},
					'the mixin g of __assets/_libs/layouts/base.pug reads item, which a loop around the call declares too (Pug reads the one where the mixin is defined): write it by hand',
				],
				[
					'a mixin inside a loop of the layout reads the variable of the loop',
					{
						'__assets/_libs/layouts/base.pug':
							'html\n  body\n    each v in [1]\n      mixin g\n        p= v\n    block content\n',
						'__assets/htdocs/index.pug': child('base', 'block content\n  +g\n'),
					},
					'the mixin g of __assets/_libs/layouts/base.pug reads v, which the layout or a file that it includes declares and a page that extends it cannot pass: write it by hand',
				],
			])('fails the run when %s', (name, files, message) => {
				const { status, said } = failedRun(
					`layout-stop-${name.replaceAll(/\W+/g, '-')}`,
					files,
				);
				expect(status).toBe(1);
				expect(said).toContain(`not converted: __assets/htdocs/index.pug: ${message}`);
			});

			test('fails the run when a layout calls a mixin of the page that extends it', () => {
				const { status, said } = failedRun('layout-calls-page', {
					'__assets/_libs/layouts/base.pug': 'html\n  body\n    +h\n    block content\n',
					'__assets/htdocs/index.pug': child(
						'base',
						'mixin h\n  p h\nblock content\n  p x\n',
					),
				});
				expect(status).toBe(1);
				expect(said).toContain(
					'not converted: __assets/htdocs/index.pug: +h is called in',
				);
			});

			test('fails each file that includes a file that could not be converted, and writes no import of it', () => {
				const page = 'html\n  body\n    include /foo.pug\n';
				const { status, said } = failedRun('failed-include', {
					'__assets/_libs/foo.pug': 'div\n  p ok\n  include ./missing.pug\n',
					'__assets/htdocs/index.pug': page,
					'__assets/htdocs/z.pug': page,
				});
				expect(status).toBe(1);
				expect(said).toContain('not converted: __assets/_libs/foo.pug: ENOENT');
				expect(said).toContain('not converted: __assets/htdocs/index.pug: ENOENT');
				expect(said).toContain('not converted: __assets/htdocs/z.pug: ENOENT');
				const output = path.join(root, 'failed-include-out');
				expect(existsSync(path.join(output, '__assets/htdocs/index.tsx'))).toBe(false);
				expect(existsSync(path.join(output, '__assets/htdocs/z.tsx'))).toBe(false);
			});
		});
	},
);
