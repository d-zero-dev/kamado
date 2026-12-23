import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The converter reads the Pug code with the acorn of the project that it converts. The
// repository has it only through its linters (espree), so the import is not a declared one.

import dz from '@d-zero/eslint-config';
import * as acorn from 'acorn';
import { Linter } from 'eslint';
import { describe, expect, test } from 'vitest';

import {
	generate,
	readPropNames,
	readSources,
	render,
} from './generate-react-prop-names.mjs';
import { committedVersion, importGenerator } from './generated-file.test-util.js';
import {
	blockText,
	booleanCondition,
	hiddenComponent,
	isIdentifierUsed,
	isNumberOrBoolean,
	jsxDeclarations,
	literalKeys,
	omittedBranchesToUndefined,
	orderImports,
	pruneUnusedImports,
	readNames,
	typedExpression,
	typedProgram,
} from './pug-to-tsx-types.mjs';
import { REACT_PROP_NAMES } from './react-prop-names.mjs';

const program = (code: string) => acorn.parse(code, { ecmaVersion: 'latest' });

describe('readNames', () => {
	test('reads the names that code reads as variables, in TSX', () => {
		const names = readNames(
			[
				'const a: Record<string, any> = b.c + d;',
				'const { e = f, g: h } = props as any;',
				'(<meta property="og:url" content={site.host + page.url} />);',
				'(<Item {...props} text={"x"} id={"?id=" + id + "&x=1"} />);',
			].join('\n'),
		);
		expect([...(names ?? [])].toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(
			['Item', 'b', 'd', 'f', 'id', 'page', 'props', 'site'].toSorted((a, b) =>
				a < b ? -1 : a > b ? 1 : 0,
			),
		);
	});

	test('does not count the text of a string, a property name or a declared name as a read', () => {
		const names = readNames('const url = "url"; (<p title="url">{x.url}</p>);');
		expect(names?.has('url')).toBe(false);
		expect(names?.has('x')).toBe(true);
	});

	test('counts a shorthand property and a component tag, and not an element, a key or a parameter', () => {
		const names = readNames(
			[
				'const o = { a, b: c, ["k"]: d };',
				'const f = (x: any) => 1;',
				'(<p><Card {...props} /><use xlinkHref="#a" /></p>);',
				'(<svg xlink:href="#b" />);',
			].join('\n'),
		);
		expect(names?.has('a')).toBe(true);
		expect(names?.has('c')).toBe(true);
		expect(names?.has('d')).toBe(true);
		expect(names?.has('Card')).toBe(true);
		for (const name of ['b', 'x', 'p', 'use', 'svg', 'xlink', 'href', 'xlinkHref']) {
			expect(names?.has(name), name).toBe(false);
		}
	});

	test('gives undefined for code that does not parse, which keeps every declaration', () => {
		expect(readNames('const a = ;')).toBeUndefined();
		expect(readNames('(<p>)')).toBeUndefined();
	});
});

describe('blockText', () => {
	test('joins the nodes of a `script.` block as they are, without a line break of its own', () => {
		const nodes = [{ val: 'a;' }, { val: '\n' }, { val: 'b;' }];
		expect(blockText(nodes)).toBe('a;\nb;');
	});

	test('keeps a blank line of the block as the one line break that Pug writes for it', () => {
		const nodes = [
			{ val: 'a;' },
			{ val: '\n' },
			{ val: '' },
			{ val: '\n' },
			{ val: 'b;' },
		];
		expect(blockText(nodes)).toBe('a;\n\nb;');
	});

	test('is empty for a block without nodes', () => {
		expect(blockText([])).toBe('');
	});
});

describe('isIdentifierUsed', () => {
	test('finds a name as a whole', () => {
		expect(isIdentifierUsed('<A {...props} />', 'props')).toBe(true);
		expect(isIdentifierUsed('f(props, x)', 'props')).toBe(true);
		expect(isIdentifierUsed('<Meta />', 'Meta')).toBe(true);
	});

	test('does not take a part of another name', () => {
		expect(isIdentifierUsed('MetaBody', 'Meta')).toBe(false);
		expect(isIdentifierUsed('allprops', 'props')).toBe(false);
		expect(isIdentifierUsed('props2', 'props')).toBe(false);
	});

	test('does not take the property of an object for the name', () => {
		expect(isIdentifierUsed('a.props.b', 'props')).toBe(false);
		expect(isIdentifierUsed('x[0].props', 'props')).toBe(false);
		expect(isIdentifierUsed('f().props', 'props')).toBe(false);
	});

	test('takes a name that has a dollar sign', () => {
		expect(isIdentifierUsed('list.map(($item) => $item)', '$item')).toBe(true);
		expect(isIdentifierUsed('a$item', '$item')).toBe(false);
		expect(isIdentifierUsed('$items', '$item')).toBe(false);
	});
});

describe('typedExpression', () => {
	test('types the parameters of an arrow function in parentheses', () => {
		expect(typedExpression('items.map((a, i) => a + i)', acorn)).toBe(
			'items.map((a: any, i: any) => a + i)',
		);
	});

	test('types the one parameter of an arrow function without parentheses', () => {
		expect(typedExpression('list.filter(x => x)', acorn)).toBe(
			'list.filter((x: any) => x)',
		);
		expect(typedExpression('list.map(async x => x)', acorn)).toBe(
			'list.map(async (x: any) => x)',
		);
	});

	test('types a function expression', () => {
		expect(typedExpression('list.map(function (a) { return a; })', acorn)).toBe(
			'list.map(function (a: any) { return a; })',
		);
	});

	test('types a pattern, a default and a rest parameter', () => {
		expect(typedExpression('a.map(({ x }) => x)', acorn)).toBe(
			'a.map(({ x }: any) => x)',
		);
		expect(typedExpression('a.map(([x]) => x)', acorn)).toBe('a.map(([x]: any) => x)');
		expect(typedExpression('a.map((x = 1) => x)', acorn)).toBe(
			'a.map((x: any = 1) => x)',
		);
		expect(typedExpression('f((...r) => r)', acorn)).toBe('f((...r: any[]) => r)');
	});

	test('types the functions inside functions', () => {
		expect(typedExpression('a.map((x) => x.map((y) => y))', acorn)).toBe(
			'a.map((x: any) => x.map((y: any) => y))',
		);
	});

	test('does not touch the text of a string, a template or a comment', () => {
		expect(typedExpression('"click a => b"', acorn)).toBe('"click a => b"');
		expect(typedExpression('"(a) => 1"', acorn)).toBe('"(a) => 1"');
		expect(typedExpression('`x => ${y}`', acorn)).toBe('`x => ${y}`');
		expect(typedExpression('f(/* (a) => a */ 1)', acorn)).toBe('f(/* (a) => a */ 1)');
	});

	test('types the function inside a template', () => {
		expect(typedExpression('`${a.map(x => x)}`', acorn)).toBe(
			'`${a.map((x: any) => x)}`',
		);
	});

	test('leaves a call, a comparison and a text that is not an expression', () => {
		expect(typedExpression('f(a, b) >= 1 ? g(c) : d', acorn)).toBe(
			'f(a, b) >= 1 ? g(c) : d',
		);
		expect(typedExpression('a ? (b : c', acorn)).toBe('a ? (b : c');
		expect(typedExpression('a; b', acorn)).toBe('a; b');
	});

	test('does not type a parameter twice', () => {
		// The TypeScript it writes is not JavaScript to read again: it is left as it is.
		const once = typedExpression('a.map((x) => x)', acorn);
		expect(typedExpression(once, acorn)).toBe(once);
	});
});

describe('isNumberOrBoolean', () => {
	const read = (code: string) =>
		isNumberOrBoolean(acorn.parseExpressionAt(code, 0, { ecmaVersion: 'latest' }));

	test.each(['1', 'true', 'l.length', 'n++', '-n', '!n', 'a == b', 'a * b', '1 + 2'])(
		'%s gives a number or a boolean',
		(code) => {
			expect(read(code)).toBe(true);
		},
	);

	test.each(['a ? 1 : b', 'a || false', '(a, b) || l.length'])(
		'%s may give a number or a boolean',
		(code) => {
			expect(read(code)).toBe(true);
		},
	);

	test.each([
		"'1'",
		'n',
		'a + b',
		'typeof n',
		'void 0',
		'l[length]',
		'f()',
		"a ? 'b' : c",
	])('%s is not known to', (code) => {
		expect(read(code)).toBe(false);
	});
});

describe('typedProgram', () => {
	test('types the functions of the statements and the constants of an object literal', () => {
		const code = 'const sources = { a: 1 }; const f = (x) => x;';
		expect(typedProgram(code, program(code))).toBe(
			'const sources: Record<string, any> = { a: 1 }; const f = (x: any) => x;',
		);
	});

	test('types every one of several declarations, from the end so that the offsets hold', () => {
		const code = 'const a = {}, b = {};';
		expect(typedProgram(code, program(code))).toBe(
			'const a: Record<string, any> = {}, b: Record<string, any> = {};',
		);
	});

	test('types a let and a var of an object literal', () => {
		const code = 'let a = {}; var b = { c: 1 };';
		expect(typedProgram(code, program(code))).toBe(
			'let a: Record<string, any> = {}; var b: Record<string, any> = { c: 1 };',
		);
	});

	test('types as any what may be another type than the first value', () => {
		const code =
			"var a = 1; let b = 'x'; const c = 2; const d = l.length; const e = 'y';";
		expect(typedProgram(code, program(code))).toBe(
			"var a: any = 1; let b: any = 'x'; const c: any = 2; const d: any = l.length; const e = 'y';",
		);
	});

	test('types as any the names that the caller names', () => {
		const code = "const a = ['x']; const b = { c: 1 }; const d = ['y'];";
		expect(typedProgram(code, program(code), new Set(['a', 'b']))).toBe(
			"const a: any = ['x']; const b: any = { c: 1 }; const d = ['y'];",
		);
	});

	test('leaves the other initialisers, a pattern and a statement that does not declare', () => {
		for (const code of [
			'const a = [1];',
			'const { a } = {};',
			'let a;',
			'x = { a: 1 };',
		]) {
			expect(typedProgram(code, program(code))).toBe(code);
		}
	});

	test('types a function declaration', () => {
		const code = 'function f(a, b) { return a + b; }';
		expect(typedProgram(code, program(code))).toBe(
			'function f(a: any, b: any) { return a + b; }',
		);
	});

	test('does not touch the text of a string', () => {
		const code = 'const s = "x => y";';
		expect(typedProgram(code, program(code))).toBe(code);
	});
});

describe('omittedBranchesToUndefined', () => {
	test('writes the false of the branches of a condition as undefined', () => {
		expect(omittedBranchesToUndefined('lang === "en" ? "_blank" : false', acorn)).toBe(
			'lang === "en" ? "_blank" : undefined',
		);
		expect(omittedBranchesToUndefined('a ? false : "x"', acorn)).toBe(
			'a ? undefined : "x"',
		);
	});

	test('goes down the nested conditions', () => {
		expect(omittedBranchesToUndefined('a ? "x" : b ? "y" : false', acorn)).toBe(
			'a ? "x" : b ? "y" : undefined',
		);
	});

	test('takes a condition in parentheses and a condition with two false branches', () => {
		expect(omittedBranchesToUndefined('(a ? "x" : false)', acorn)).toBe(
			'(a ? "x" : undefined)',
		);
		expect(omittedBranchesToUndefined('a ? false : false', acorn)).toBe(
			'a ? undefined : undefined',
		);
	});

	test('writes the null of the branches of a condition as undefined too', () => {
		expect(
			omittedBranchesToUndefined('opens ? "noopener noreferrer" : null', acorn),
		).toBe('opens ? "noopener noreferrer" : undefined');
		expect(omittedBranchesToUndefined('a ? null : "x"', acorn)).toBe(
			'a ? undefined : "x"',
		);
		expect(omittedBranchesToUndefined('a ? "x" : b ? null : false', acorn)).toBe(
			'a ? "x" : b ? undefined : undefined',
		);
	});

	test('keeps the false of a boolean prop and still changes its null', () => {
		const options = { keepFalse: true };
		expect(omittedBranchesToUndefined('on ? "true" : false', acorn, options)).toBe(
			'on ? "true" : false',
		);
		expect(omittedBranchesToUndefined('on ? true : null', acorn, options)).toBe(
			'on ? true : undefined',
		);
		expect(omittedBranchesToUndefined('a ? false : null', acorn, options)).toBe(
			'a ? false : undefined',
		);
	});

	test('leaves a false or a null that is not a branch of the condition', () => {
		expect(omittedBranchesToUndefined('f(a ? 1 : false)', acorn)).toBe(
			'f(a ? 1 : false)',
		);
		expect(omittedBranchesToUndefined('a === false', acorn)).toBe('a === false');
		expect(omittedBranchesToUndefined('a === null', acorn)).toBe('a === null');
		expect(omittedBranchesToUndefined('false', acorn)).toBe('false');
		expect(omittedBranchesToUndefined('null', acorn)).toBe('null');
		expect(omittedBranchesToUndefined('a && "x"', acorn)).toBe('a && "x"');
		expect(omittedBranchesToUndefined('a ? 1 : f(null)', acorn)).toBe('a ? 1 : f(null)');
	});

	test('leaves the other literals of the branches', () => {
		expect(omittedBranchesToUndefined('a ? 0 : ""', acorn)).toBe('a ? 0 : ""');
		expect(omittedBranchesToUndefined('a ? true : /x/', acorn)).toBe('a ? true : /x/');
		expect(omittedBranchesToUndefined('a ? "null" : "false"', acorn)).toBe(
			'a ? "null" : "false"',
		);
	});

	test('leaves what is not an expression of JavaScript', () => {
		expect(omittedBranchesToUndefined('a ? (b : false', acorn)).toBe('a ? (b : false');
	});
});

describe('literalKeys', () => {
	test('lists the keys of an object literal', () => {
		expect(literalKeys('{ lang, a: 1, "b-c": 2 }', acorn)).toEqual(['lang', 'a', 'b-c']);
	});

	test('takes a number as a key, a method and a getter', () => {
		expect(literalKeys('{ 1: x, f() {}, get g() { return 1; } }', acorn)).toEqual([
			'1',
			'f',
			'g',
		]);
	});

	test('knows nothing of a spread, a computed key or another expression', () => {
		expect(literalKeys('{ lang, ...rest }', acorn)).toEqual([]);
		expect(literalKeys('{ [key]: 1 }', acorn)).toEqual([]);
		expect(literalKeys('props', acorn)).toEqual([]);
		expect(literalKeys('{ a: ', acorn)).toEqual([]);
	});
});

describe('pruneUnusedImports', () => {
	test('drops the names that nothing uses, and a line with no name left', () => {
		const text = [
			"import { html, m } from 'kamado/jsx';",
			"import { A, B } from './a.tsx';",
			"import { C } from './c.tsx';",
			"import D from './d.tsx';",
			"import E from './e.tsx';",
			'',
			'const x = <A>{html(1)}<E /></A>;',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			[
				"import { html } from 'kamado/jsx';",
				"import { A } from './a.tsx';",
				"import E from './e.tsx';",
				'',
				'const x = <A>{html(1)}<E /></A>;',
			].join('\n'),
		);
	});

	test('a name that is only part of another name is not used', () => {
		const text = ["import { Meta } from './m.tsx';", '', 'const x = MetaBody;'].join(
			'\n',
		);
		expect(pruneUnusedImports(text)).toBe('const x = MetaBody;');
	});

	test('a name in the text of an element or of a string is not used', () => {
		const text = [
			"import { html } from 'kamado/jsx';",
			"import { Card } from './c.tsx';",
			'',
			"const x = <html title='Card'>Card</html>;",
		].join('\n');
		expect(pruneUnusedImports(text)).toBe("const x = <html title='Card'>Card</html>;");
	});

	test('a name in code that does not parse is used where it appears', () => {
		const text = ["import { A, B } from './a.tsx';", '', 'const = A;'].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			["import { A } from './a.tsx';", '', 'const = A;'].join('\n'),
		);
	});

	test('a name that is only the property of an object is not used', () => {
		const text = ["import { Meta } from './m.tsx';", '', 'const x = props.Meta;'].join(
			'\n',
		);
		expect(pruneUnusedImports(text)).toBe('const x = props.Meta;');
	});

	test('a name with a dollar sign is read as it is', () => {
		const text = ["import { $a, $b } from './m.tsx';", '', 'const x = $a;'].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			["import { $a } from './m.tsx';", '', 'const x = $a;'].join('\n'),
		);
	});

	test('leaves a module that uses all of its imports, and a form that it does not read', () => {
		const text = [
			"import F from './f.tsx';",
			"import type { T } from './t.ts';",
			'',
			'const x = F;',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(text);
	});

	test('takes the blank line of a group with no name left, and keeps one between the others', () => {
		const text = [
			"import { html } from 'kamado/jsx';",
			'',
			"import A from '../a.tsx';",
			'',
			"import B from './b.tsx';",
			'',
			'const x = [html, B];',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			[
				"import { html } from 'kamado/jsx';",
				'',
				"import B from './b.tsx';",
				'',
				'const x = [html, B];',
			].join('\n'),
		);
	});

	test('takes the blank line of the first group when it has no name left', () => {
		const text = [
			"import { html } from 'kamado/jsx';",
			'',
			"import A from './a.tsx';",
			'',
			'const x = A;',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			["import A from './a.tsx';", '', 'const x = A;'].join('\n'),
		);
	});

	test('reads an import of several lines, and drops it whole when no name is used', () => {
		const text = [
			'import {',
			'\tA,',
			'\tB,',
			"} from './a.tsx';",
			'import {',
			'\tC,',
			"} from './c.tsx';",
			'',
			'const x = A;',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			["import { A } from './a.tsx';", '', 'const x = A;'].join('\n'),
		);
	});

	test('keeps an import of several lines as it is when every name is used', () => {
		const text = [
			'import {',
			'\tA,',
			'\tB,',
			"} from './a.tsx';",
			'',
			'const x = [A, B];',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(text);
	});

	test('reads the local name of `a as b`, and a double-quoted module path', () => {
		const text = ['import { a as b, c as d } from "./a.tsx";', '', 'const x = b;'].join(
			'\n',
		);
		expect(pruneUnusedImports(text)).toBe(
			['import { a as b } from "./a.tsx";', '', 'const x = b;'].join('\n'),
		);
	});

	test('counts a line of white space as a blank line, and writes it empty', () => {
		const text = [
			"import { html } from 'kamado/jsx';",
			'  \t',
			"import A from '../a.tsx';",
			'',
			"import B from './b.tsx';",
			'',
			'const x = [html, B];',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			[
				"import { html } from 'kamado/jsx';",
				'',
				"import B from './b.tsx';",
				'',
				'const x = [html, B];',
			].join('\n'),
		);
	});

	test('does not read a line of white space as the code below the imports', () => {
		const text = ['  ', "import A from './a.tsx';", '', 'const x = A;'].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			["import A from './a.tsx';", '', 'const x = A;'].join('\n'),
		);
	});

	test('reads the name of an inline `type` specifier', () => {
		const text = [
			"import { type T, type U, A } from './t.ts';",
			'',
			'const x: T = A;',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(
			["import { type T, A } from './t.ts';", '', 'const x: T = A;'].join('\n'),
		);
	});

	test('keeps the line break at the end of a module that is only imports', () => {
		expect(pruneUnusedImports("import './a.css';\n\n")).toBe("import './a.css';\n");
		expect(pruneUnusedImports("import './a.css';")).toBe("import './a.css';");
	});

	test('leaves the imports below a comment as they are', () => {
		const text = ['// @ts-check', "import A from './a.tsx';", '', 'const x = 1;'].join(
			'\n',
		);
		expect(pruneUnusedImports(text)).toBe(text);
	});

	test('leaves a statement that it does not read, and the names that only it uses', () => {
		const text = [
			"import type { T } from './t.ts';",
			"import * as ns from './ns.ts';",
			"import D, { E } from './d.tsx';",
			"import './side.css';",
			'',
			'const x = 1;',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(text);
	});

	test('leaves the blank lines of the code below the imports', () => {
		const text = [
			"import A from './a.tsx';",
			'',
			'const x = A;',
			'',
			'',
			'const y = 1;',
		].join('\n');
		expect(pruneUnusedImports(text)).toBe(text);
	});
});

describe('orderImports', () => {
	const line = (spec: string) => `import X from '${spec}';`;
	const entry = (spec: string) => ({ spec, line: line(spec) });

	test('puts the packages, the parents, the siblings and the index in this order, a blank line apart', () => {
		expect(
			orderImports(
				['./index.js', './a.tsx', '../b.tsx', 'kamado/jsx', '../../c.tsx'].map((spec) =>
					entry(spec),
				),
			),
		).toEqual([
			line('kamado/jsx'),
			'',
			line('../../c.tsx'),
			line('../b.tsx'),
			'',
			line('./a.tsx'),
			'',
			line('./index.js'),
		]);
	});

	test('takes `./index.tsx` for a sibling: only `.`, `./`, `./index` and `./index.js` are the index', () => {
		expect(
			orderImports(
				['./index.js', './index.tsx', './a.tsx', './index', '.', './'].map((spec) =>
					entry(spec),
				),
			),
		).toEqual([
			line('./a.tsx'),
			line('./index.tsx'),
			'',
			line('.'),
			line('./'),
			line('./index'),
			line('./index.js'),
		]);
	});

	test('sorts a group by the module path, a segment at a time', () => {
		expect(
			orderImports(
				[
					'../mixin/meta.tsx',
					'../component/c-header.tsx',
					'../component/c-footer.tsx',
				].map((spec) => entry(spec)),
			),
		).toEqual([
			line('../component/c-footer.tsx'),
			line('../component/c-header.tsx'),
			line('../mixin/meta.tsx'),
		]);
	});

	test('keeps the order of the lines of one module', () => {
		const lines = [
			{ spec: './a.tsx', line: "import A from './a.tsx';" },
			{ spec: './a.tsx', line: "import { B } from './a.tsx';" },
		];
		expect(orderImports(lines)).toEqual(lines.map((l) => l.line));
	});

	test('writes nothing for no import', () => {
		expect(orderImports([])).toEqual([]);
	});

	test('puts the built-in modules before the packages, and the `@alias/**` and scoped paths among the packages', () => {
		expect(
			orderImports(
				[
					'./a.tsx',
					'../b.tsx',
					'@alias/c.tsx',
					'@scope/pkg',
					'kamado/jsx',
					'fs/promises',
					'node:path',
				].map((spec) => entry(spec)),
			),
		).toEqual([
			line('fs/promises'),
			line('node:path'),
			'',
			line('@alias/c.tsx'),
			line('@scope/pkg'),
			line('kamado/jsx'),
			'',
			line('../b.tsx'),
			'',
			line('./a.tsx'),
		]);
	});

	describe('against the import-x/order of @d-zero/eslint-config', () => {
		const config = dz.configs.node.find((c) => c.rules?.['import-x/order']);
		if (!config?.rules) throw new Error('@d-zero/eslint-config has no import-x/order');
		const flat: Linter.Config[] = [
			{
				plugins: config.plugins,
				rules: { 'import-x/order': config.rules['import-x/order'] },
				languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
			},
		];
		const filename = path.join(import.meta.dirname, 'order.mjs');
		const specs = [
			'node:fs',
			'fs/promises',
			'path',
			'kamado/jsx',
			'@scope/pkg',
			'@scope/pkg/sub',
			'@alias/a.tsx',
			'@alias/a/b.tsx',
			'../../z.tsx',
			'../C-Header.tsx',
			'../a.tsx',
			'../c-footer.tsx',
			'../c-footer/index.tsx',
			'../component/c-header.tsx',
			'./C-Header.tsx',
			'./a.tsx',
			'./c-footer.tsx',
			'./c-footer/index.tsx',
			'./mixin/meta.tsx',
			'./index.tsx',
			'./index.js',
			'./index',
			'.',
		];
		const importOf = (spec: string, i: number) => ({
			spec,
			line: `import X${i} from '${spec}';`,
		});
		/**
		 * A shuffle that is the same on every run.
		 * @param seed
		 */
		const shuffled = (seed: number) => {
			const out = [...specs];
			let state = seed;
			for (let i = out.length - 1; i > 0; i--) {
				state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
				const j = state % (i + 1);
				const swapped = out[i];
				out[i] = out[j];
				out[j] = swapped;
			}
			return out;
		};

		test('gives the order that the rule has nothing to fix in, whatever the order of the lines', () => {
			const linter = new Linter({ configType: 'flat' });
			for (let seed = 1; seed <= 40; seed++) {
				const entries = shuffled(seed).map((spec, i) => importOf(spec, i));
				const ordered = orderImports(entries).join('\n');
				expect(linter.verify(ordered, flat, { filename }), `seed ${seed}`).toEqual([]);
			}
		});

		test('is not a vacuous check: the rule reports the lines before they are ordered', () => {
			const linter = new Linter({ configType: 'flat' });
			const entries = shuffled(1).map((spec, i) => importOf(spec, i));
			const messages = linter.verify(entries.map(({ line }) => line).join('\n'), flat, {
				filename,
			});
			expect(messages.length).toBeGreaterThan(0);
		});
	});
});

describe('booleanCondition', () => {
	test('gives a negation and a comparison as they are', () => {
		expect(booleanCondition('!options.hideOriginal', acorn)).toBe(
			'!options.hideOriginal',
		);
		expect(booleanCondition('!(a || b)', acorn)).toBe('!(a || b)');
		expect(booleanCondition('lang === "en"', acorn)).toBe('lang === "en"');
		expect(booleanCondition('a.length >= 1', acorn)).toBe('a.length >= 1');
		expect(booleanCondition('"x" in obj', acorn)).toBe('"x" in obj');
		expect(booleanCondition('a instanceof B', acorn)).toBe('a instanceof B');
	});

	test('gives the booleans joined by && or || in parentheses, as the left side of a &&', () => {
		expect(booleanCondition('a === 1 || b === 2', acorn)).toBe('(a === 1 || b === 2)');
		expect(booleanCondition('!a && b > 1', acorn)).toBe('(!a && b > 1)');
	});

	test('leaves a condition that may not be a boolean to the caller', () => {
		expect(booleanCondition('items.length', acorn)).toBeUndefined();
		expect(booleanCondition('a && b', acorn)).toBeUndefined();
		expect(booleanCondition('a === 1 || b', acorn)).toBeUndefined();
		expect(booleanCondition('a ?? !b', acorn)).toBeUndefined();
		expect(booleanCondition('a ? !b : !c', acorn)).toBeUndefined();
		expect(booleanCondition('f(!a)', acorn)).toBeUndefined();
		expect(booleanCondition('a, !b', acorn)).toBeUndefined();
	});

	test('leaves a source that is wrapped in parentheses of its own to the caller', () => {
		expect(booleanCondition('(!a)', acorn)).toBeUndefined();
	});

	test('leaves a source that is not an expression to the caller', () => {
		expect(booleanCondition('a ===', acorn)).toBeUndefined();
	});
});

describe('jsxDeclarations', () => {
	test('declares Invoker Commands; <html static> comes from kamado/jsx', () => {
		const text = jsxDeclarations();
		expect(text).toContain("declare module 'react'");
		expect(text).toContain('command?: string | undefined;');
		expect(text).toContain('commandfor?: string | undefined;');
		expect(text).toContain('kamado/jsx');
		expect(text).not.toContain('interface HtmlHTMLAttributes<T>');
		expect(text).not.toContain('static?: boolean | undefined;');
	});
});

describe('readPropNames', () => {
	const map = (lines: string[]) =>
		[
			'possibleStandardNames = {',
			...lines,
			'      },',
			'      warnedProperties = {},',
		].join('\n');

	test('reads the names that React spells differently, sorted', () => {
		expect(
			readPropNames(map(['        srcset: "srcSet",', '        datetime: "dateTime",'])),
		).toEqual([
			['datetime', 'dateTime'],
			['srcset', 'srcSet'],
		]);
	});

	test('reads a name in quotes, with a hyphen, a colon or a digit', () => {
		expect(
			readPropNames(
				map([
					'        "accept-charset": "acceptCharset",',
					'        "xlink:href": "xlinkHref",',
					'        k1: "k1Name",',
				]),
			),
		).toEqual([
			['accept-charset', 'acceptCharset'],
			['k1', 'k1Name'],
			['xlink:href', 'xlinkHref'],
		]);
	});

	test('leaves out a name that is spelt the same', () => {
		expect(readPropNames(map(['        alt: "alt",']))).toEqual([]);
	});

	test('leaves out the event handlers', () => {
		expect(readPropNames(map(['        onclick: "onClick",']))).toEqual([]);
	});

	test('fails loudly when the map is not found or a line is not understood', () => {
		expect(() => readPropNames('nothing here')).toThrow('not found');
		expect(() => readPropNames('possibleStandardNames = {\n  a: "b",')).toThrow(
			'end of possibleStandardNames',
		);
		expect(() => readPropNames(map(['        a: [1],']))).toThrow('not understood');
	});
});

describe('the table of React prop names', () => {
	const names = new Map(REACT_PROP_NAMES as [string, string][]);

	test('has the names that the types of @types/react ask for', () => {
		expect(names.get('datetime')).toBe('dateTime');
		expect(names.get('srcset')).toBe('srcSet');
		expect(names.get('colspan')).toBe('colSpan');
		expect(names.get('maxlength')).toBe('maxLength');
		expect(names.get('readonly')).toBe('readOnly');
	});

	test('has no event handler and no name that is already React spelling', () => {
		expect([...names.keys()].filter((name) => name.startsWith('on'))).toEqual([]);
		expect([...names].filter(([attribute, prop]) => attribute === prop)).toEqual([]);
	});

	test('react-dom is the version package.json declares', () => {
		const declared: string = JSON.parse(
			readFileSync(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
		).devDependencies['react-dom'];
		expect(readSources().version).toBe(declared);
	});

	test('is what the generator writes for the installed react-dom, apart from the version in the header', () => {
		const { source } = readSources();
		const committed = readFileSync(
			path.resolve(import.meta.dirname, 'react-prop-names.mjs'),
			'utf8',
		);
		const version = committedVersion(
			committed,
			/^\/\/ Source: the possibleStandardNames of react-dom (\S+) /mu,
		);
		// If this fails after react-dom was upgraded: node scripts/generate-react-prop-names.mjs
		expect(render(readPropNames(source), version)).toBe(committed);
	});

	test('running the generator writes the table to its file', () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'kamado-react-prop-names-'));
		try {
			const output = path.join(dir, 'react-prop-names.mjs');
			generate(output);
			const { source, version } = readSources();
			expect(readFileSync(output, 'utf8')).toBe(render(readPropNames(source), version));
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('importing the generator writes nothing', () => {
		expect(
			importGenerator(
				path.resolve(import.meta.dirname, 'generate-react-prop-names.mjs'),
				[path.resolve(import.meta.dirname, 'react-prop-names.mjs')],
			),
		).toEqual({ status: 0, stdout: '', changed: [] });
	});

	test('the table says which react-dom it was made from', () => {
		expect(render([['a', 'b']], '9.9.9').split('\n')[1]).toBe(
			'// Source: the possibleStandardNames of react-dom 9.9.9 (cjs/react-dom-server.node.development.js).',
		);
	});
});

describe('hiddenComponent', () => {
	test.each([
		['function Item() {} const f = (Item) => <Item />;', 'Item'],
		["import Item from './x'; const f = ([Item]) => <Item />;", 'Item'],
		["import { Item } from './x'; const Item = 1; const f = () => <Item />;", 'Item'],
		// A variable that only names an element hides nothing.
		['const f = (name) => { const DynTag = name; return <DynTag />; };', undefined],
		// What another function binds is not seen.
		['function Item() {} const f = (Item) => Item; const g = () => <Item />;', undefined],
	])('%s -> %s', (code, name) => {
		expect(hiddenComponent(code)).toBe(name);
	});
});
