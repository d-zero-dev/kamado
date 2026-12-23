/**
 * The pure parts of `pug-to-tsx.mjs`: what makes its output pass the type check of
 * `@d-zero/tsconfig` (strictest), types for the JavaScript that Pug code is and the
 * declarations of what the pages use and `@types/react` does not have, and the check that
 * no variable of the output hides a component (`hiddenComponent`).
 *
 * The JavaScript is changed through its syntax tree (acorn): only the places that the tree
 * names get a type, so that the text of a string or a comment is never touched.
 */

import { builtinModules } from 'node:module';

// The parser of TSX is the TypeScript of the clone that runs the converter (a
// devDependency of the repository), not one of the project: the code it reads is the
// output of the converter, which a project does not need to be able to read.
import ts from 'typescript';

/**
 * @typedef {{
 * 	parse: (input: string, options: { ecmaVersion: 'latest' }) => any;
 * 	parseExpressionAt: (input: string, offset: number, options: { ecmaVersion: 'latest' }) => any;
 * }} Parser - What the converter takes of acorn (the one of the project that it converts)
 */

/**
 * Whether the code reads an identifier: the name as a whole (not a part of another name)
 * and not as the property of an object (`a.props` is not the `props`; `...props` is).
 * Text and strings that hold the name count as a use, which only keeps what could go.
 * @param {string} code - The code
 * @param {string} name - An identifier (`$` is allowed)
 * @returns {boolean}
 * @example
 * isIdentifierUsed('<A {...props} />', 'props'); // true
 * isIdentifierUsed('a.props.b', 'props'); // false
 * isIdentifierUsed('MetaBody', 'Meta'); // false
 */
export function isIdentifierUsed(code, name) {
	const escaped = name.replaceAll('$', String.raw`\$`);
	return new RegExp(`(?<![\\w$])(?<![\\w$)\\]]\\.)${escaped}(?![\\w$])`).test(code);
}

/**
 * A component that a variable of the output hides: a tag that names a component which the
 * module declares or imports, where a variable or a parameter of the same name is seen, is
 * the variable to the code. A variable that only names an element (`const DynTag = ...`)
 * hides nothing.
 * @param {string} code - A module of TSX
 * @returns {string | undefined} The name, if there is one
 * @example
 * hiddenComponent('function Item() {} const f = (Item) => <Item />;'); // 'Item'
 * hiddenComponent('const f = (name) => { const DynTag = name; return <DynTag />; };'); // undefined
 */
export function hiddenComponent(code) {
	const file = ts.createSourceFile(
		'c.tsx',
		code,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX,
	);
	/** @type {Set<string>[]} */
	const scopes = [];
	/** @type {string | undefined} */
	let hidden;
	/**
	 * The names that the variables of a function (or of the module) bind.
	 * @param {ts.Node} root
	 */
	const bound = (root) => {
		/** @type {Set<string>} */
		const names = new Set();
		/** @param {ts.Node} node */
		const collect = (node) => {
			// A function or a class that the code declares, but not those of the module, which
			// are the components.
			if (
				(ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) &&
				node.name &&
				node.parent !== file
			) {
				names.add(node.name.text);
			}
			if (ts.isFunctionLike(node)) return;
			if (
				(ts.isVariableDeclaration(node) || ts.isBindingElement(node)) &&
				ts.isIdentifier(node.name)
			) {
				names.add(node.name.text);
			}
			ts.forEachChild(node, collect);
		};
		if (ts.isFunctionLike(root)) {
			for (const parameter of root.parameters) {
				if (ts.isIdentifier(parameter.name)) names.add(parameter.name.text);
				else collect(parameter.name);
			}
			if ('body' in root && root.body) collect(root.body);
		} else {
			ts.forEachChild(root, collect);
		}
		return names;
	};
	/** @param {ts.Node} node */
	const visit = (node) => {
		const isScope = ts.isSourceFile(node) || ts.isFunctionLike(node);
		if (isScope) scopes.push(bound(node));
		if (
			(ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
			ts.isIdentifier(node.tagName)
		) {
			const name = node.tagName.text;
			if (components.has(name) && scopes.some((names) => names.has(name))) {
				hidden ??= name;
			}
		}
		ts.forEachChild(node, visit);
		if (isScope) scopes.pop();
	};
	/** @type {Set<string>} */
	const components = new Set();
	for (const statement of file.statements) {
		if (ts.isFunctionDeclaration(statement) && statement.name) {
			components.add(statement.name.text);
		} else if (ts.isImportDeclaration(statement) && statement.importClause) {
			const { name, namedBindings } = statement.importClause;
			if (name) components.add(name.text);
			if (namedBindings && ts.isNamedImports(namedBindings)) {
				for (const element of namedBindings.elements) components.add(element.name.text);
			}
		}
	}
	visit(file);
	return hidden;
}

/**
 * Whether an identifier is a read of a variable: not a name it declares, the name of a
 * property or an attribute, a type, or a label.
 * @param {ts.Identifier} node
 * @returns {boolean}
 */
function isRead(node) {
	const p = node.parent;
	if (ts.isPropertyAccessExpression(p)) return p.expression === node;
	// `<meta>` is an element; `<Item>` reads the component.
	if (
		(ts.isJsxOpeningElement(p) ||
			ts.isJsxSelfClosingElement(p) ||
			ts.isJsxClosingElement(p)) &&
		p.tagName === node
	) {
		return /^[A-Z_$]/.test(node.text);
	}
	// A type, and the parts of a name like `xlink:href`.
	if (ts.isQualifiedName(p) || ts.isTypeReferenceNode(p) || ts.isJsxNamespacedName(p)) {
		return false;
	}
	if (ts.isBindingElement(p)) return p.initializer === node;
	if (
		(ts.isPropertyAssignment(p) ||
			ts.isJsxAttribute(p) ||
			ts.isMethodDeclaration(p) ||
			ts.isPropertySignature(p) ||
			ts.isVariableDeclaration(p) ||
			ts.isParameter(p) ||
			ts.isFunctionDeclaration(p) ||
			ts.isFunctionExpression(p) ||
			ts.isClassDeclaration(p)) &&
		p.name === node
	) {
		return false;
	}
	return !ts.isLabeledStatement(p) && !ts.isBreakOrContinueStatement(p);
}

/**
 * The names that TSX code reads as variables, or undefined when it does not parse (the
 * caller then keeps everything). The text of a string or an attribute, the name of a
 * property, and a name the code declares are not reads. Scopes are not looked at: the
 * parameter `x` that a function reads is a read of `x`, which only keeps a declaration
 * of another `x` that could go.
 * @param {string} code - TSX statements
 * @returns {Set<string> | undefined}
 * @example
 * readNames('const a = b.c; (<meta property="og:url" content={d} />);'); // Set { 'b', 'd' }
 * readNames('const a = ;'); // undefined
 */
export function readNames(code) {
	const { diagnostics } = ts.transpileModule(code, {
		fileName: 'c.tsx',
		reportDiagnostics: true,
		compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.Latest },
	});
	if (diagnostics === undefined || diagnostics.length > 0) return;
	const file = ts.createSourceFile(
		'c.tsx',
		code,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX,
	);
	/** @type {Set<string>} */
	const names = new Set();
	/** @param {ts.Node} node */
	const visit = (node) => {
		if (ts.isIdentifier(node) && isRead(node)) names.add(node.text);
		ts.forEachChild(node, visit);
	};
	visit(file);
	return names;
}

/**
 * @typedef {{ start: number; end: number; text: string }} Edit - A replacement in a text
 */

/**
 * Whether an expression gives a number or a boolean, by how it is written.
 * @param {any} node - An expression
 * @returns {boolean}
 * @example
 * isNumberOrBoolean(acorn.parseExpressionAt('list.length + 1', 0, { ecmaVersion: 'latest' })); // true
 */
export function isNumberOrBoolean(node) {
	switch (node?.type) {
		case 'Literal': {
			return typeof node.value === 'number' || typeof node.value === 'boolean';
		}
		case 'MemberExpression': {
			return !node.computed && node.property.name === 'length';
		}
		case 'UpdateExpression': {
			return true;
		}
		case 'UnaryExpression': {
			return node.operator !== 'typeof' && node.operator !== 'void';
		}
		case 'BinaryExpression': {
			return (
				node.operator !== '+' ||
				(isNumberOrBoolean(node.left) && isNumberOrBoolean(node.right))
			);
		}
		case 'ConditionalExpression': {
			return isNumberOrBoolean(node.consequent) || isNumberOrBoolean(node.alternate);
		}
		case 'LogicalExpression': {
			return isNumberOrBoolean(node.left) || isNumberOrBoolean(node.right);
		}
		default: {
			return false;
		}
	}
}

/**
 * Whether a variable of Pug code may hold, or be used as, something else than the type that
 * TypeScript takes from its first value: a `var` or a `let`, and a number or a boolean
 * (`title=n`, where the type of the attribute is a string). An object, an empty list and a
 * variable without a first value have types of their own.
 * @param {any} init - The first value, if any
 * @param {string} kind - `var`, `let` or `const`
 * @returns {boolean}
 */
function isLoose(init, kind) {
	if (!init || /Function|ObjectExpression/.test(init.type)) return false;
	if (init.type === 'ArrayExpression' && init.elements.length === 0) return false;
	return kind !== 'const' || isNumberOrBoolean(init);
}

/**
 * Where the types go in the tree of Pug code: the parameters of the functions, which
 * `noImplicitAny` refuses without a type, and (in a program) the variables whose type is not
 * that of their first value (see {@link isLoose}) and the constants that an object literal
 * initialises, which are indexed by a name known only when the page is built.
 * @param {string} code - The code the tree was read from
 * @param {any} tree - A Program, or an expression
 * @param {ReadonlySet<string>} [loose] - Variables that are `any` whatever their first value
 * @returns {Edit[]}
 */
function typeEdits(code, tree, loose = new Set()) {
	/** @type {Edit[]} */
	const edits = [];
	/**
	 * @param {number} at - Offset
	 * @param {string} text - What to put there
	 */
	const insert = (at, text) => edits.push({ start: at, end: at, text });
	/**
	 * @param {any} param - A parameter of a function
	 * @param {any} fn - The function
	 */
	const annotate = (param, fn) => {
		switch (param.type) {
			case 'Identifier': {
				// `x => x` (or `async x => x`) has no parentheses: there is no `(` before its one
				// parameter, from the start of the function.
				if (
					fn.type === 'ArrowFunctionExpression' &&
					!code.slice(fn.start, param.start).includes('(')
				) {
					// `x => x` has no parentheses to put the type in.
					edits.push({
						start: param.start,
						end: param.end,
						text: `(${param.name}: any)`,
					});
				} else {
					insert(param.end, ': any');
				}
				break;
			}
			case 'ObjectPattern':
			case 'ArrayPattern': {
				insert(param.end, ': any');
				break;
			}
			case 'AssignmentPattern': {
				insert(param.left.end, ': any');
				break;
			}
			case 'RestElement': {
				if (param.argument.type === 'Identifier') {
					insert(param.argument.end, ': any[]');
				}
				break;
			}
		}
	};
	/** @param {any} node */
	const visit = (node) => {
		if (!node || typeof node.type !== 'string') {
			return;
		}
		if (
			node.type === 'ArrowFunctionExpression' ||
			node.type === 'FunctionExpression' ||
			node.type === 'FunctionDeclaration'
		) {
			for (const param of node.params) {
				annotate(param, node);
			}
		}
		for (const key of Object.keys(node)) {
			const value = node[key];
			if (Array.isArray(value)) {
				for (const child of value) {
					visit(child);
				}
			} else if (value && typeof value.type === 'string') {
				visit(value);
			}
		}
	};
	visit(tree);
	if (tree.type === 'Program') {
		for (const node of tree.body) {
			if (node.type !== 'VariableDeclaration') {
				continue;
			}
			for (const d of node.declarations) {
				if (
					d.id.type === 'Identifier' &&
					(loose.has(d.id.name) || isLoose(d.init, node.kind))
				) {
					insert(d.id.end, ': any');
					continue;
				}
				if (d.id.type === 'Identifier' && d.init?.type === 'ObjectExpression') {
					insert(d.id.end, ': Record<string, any>');
				}
				// The element type of an empty list that only another name fills is not known.
				if (
					d.id.type === 'Identifier' &&
					d.init?.type === 'ArrayExpression' &&
					d.init.elements.length === 0
				) {
					insert(d.id.end, ': any[]');
				}
			}
		}
	}
	return edits;
}

/**
 * @param {string} code - A text
 * @param {readonly Edit[]} edits - Replacements, in any order
 * @returns {string}
 */
function applyEdits(code, edits) {
	let out = code;
	for (const edit of edits.toSorted((a, b) => b.start - a.start)) {
		out = `${out.slice(0, edit.start)}${edit.text}${out.slice(edit.end)}`;
	}
	return out;
}

/**
 * An expression of Pug code (plain JavaScript) with the types that `noImplicitAny` asks
 * for: the parameters of its functions are `any` (`(item) =>` becomes `(item: any) =>`,
 * `x =>` becomes `(x: any) =>`, `({ a }) =>` becomes `({ a }: any) =>`, `(a = 1) =>`
 * becomes `(a: any = 1) =>`, `(...r) =>` becomes `(...r: any[]) =>`). A text that is not an
 * expression is returned as it is.
 * @param {string} code - JavaScript
 * @param {Parser} acorn - The parser
 * @returns {string} TypeScript
 * @example
 * typedExpression('items.map((a, i) => a + i).filter(x => x)', acorn);
 * // 'items.map((a: any, i: any) => a + i).filter((x: any) => x)'
 */
export function typedExpression(code, acorn) {
	let node;
	try {
		node = acorn.parseExpressionAt(code, 0, { ecmaVersion: 'latest' });
	} catch {
		return code;
	}
	if (node.end !== code.trimEnd().length) {
		return code;
	}
	return applyEdits(code, typeEdits(code, node));
}

/**
 * The statements of Pug code (plain JavaScript) with the types that `noImplicitAny` asks
 * for: those of {@link typedExpression}, the constants that an object literal initialises
 * are `Record<string, any>` (`const a = { b: 1 }` becomes
 * `const a: Record<string, any> = { b: 1 }`), and a variable that can be assigned to again, or
 * whose value is a number or a boolean, is `any` (`var n = 1` becomes `var n: any = 1`).
 * @param {string} code - JavaScript
 * @param {any} program - Its syntax tree (acorn)
 * @param {ReadonlySet<string>} [loose] - Variables that are `any` whatever their first value
 * @returns {string} TypeScript
 * @example
 * typedProgram('const a = { b: 1 };', acorn.parse('const a = { b: 1 };', { ecmaVersion: 'latest' }));
 * // 'const a: Record<string, any> = { b: 1 };'
 */
export function typedProgram(code, program, loose) {
	return applyEdits(code, typeEdits(code, program, loose));
}

/**
 * The text of a `script.` or `style.` block of Pug, from its text nodes. The line breaks of
 * such a block are nodes of their own (`a;`, `\n`, `b;`), so the values are joined as they
 * are: a line break written between them would make three of each.
 * @param {readonly { val: string }[]} nodes - The text nodes of the block
 * @returns {string}
 * @example
 * blockText([{ val: 'a;' }, { val: '\n' }, { val: 'b;' }]); // 'a;\nb;'
 */
export function blockText(nodes) {
	return nodes.map((node) => node.val).join('');
}

/**
 * The module without the imports that nothing below uses: a page imports the mixins of a
 * file that it includes, and `noUnusedLocals` refuses what it does not call. A name counts
 * as used when the code below the imports reads it (see {@link readNames}), or, in code that
 * does not parse, when it appears there (see {@link isIdentifierUsed}).
 * Only the block of imports at the top is read (it ends at the first line that is neither
 * blank nor an import statement, so a comment above the imports leaves them as they are), a
 * statement at a time (it may take several lines), and only two forms are changed: `import { A, B as C } from '...';` and
 * `import A from '...';`. A statement of any other form (`import type`, a namespace, a
 * default with names, a side effect) stays as it is. The blank lines that the dropped
 * statements leave in the block (a group with nothing left) go with them, so that the groups
 * that {@link orderImports} writes stay one blank line apart; a line of white space counts
 * as a blank one.
 * @param {string} text - The module
 * @returns {string}
 * @example
 * pruneUnusedImports("import { A, B } from './a.tsx';\nimport C from './c.tsx';\nconst x = A;");
 * // "import { A } from './a.tsx';\nconst x = A;"
 */
export function pruneUnusedImports(text) {
	const { items, rest } = splitImportBlock(text);
	const names = readNames(rest);
	/** @type {string[]} */
	const tidy = [];
	for (const item of items) {
		const kept = item === '' ? item : pruneStatement(item, rest, names);
		if (kept === undefined) continue;
		if (kept === '' && (tidy.length === 0 || tidy.at(-1) === '')) continue;
		tidy.push(kept);
	}
	if (rest !== '') return [...tidy, rest].join('\n');
	while (tidy.at(-1) === '') tidy.pop();
	return tidy.length > 0 && text.endsWith('\n')
		? `${tidy.join('\n')}\n`
		: tidy.join('\n');
}

/**
 * One statement that starts with `import` and ends at the quote that closes its module path.
 * It may be several lines long; the line break after it is part of the match.
 */
const IMPORT_STATEMENT =
	/^import\s[^;'"]*(?:'[^']*'|"[^"]*")[^\S\n]*(?:;[^\S\n]*)?(?:\n|$)/;

/**
 * The block of imports at the top of the module: its import statements (as they are written,
 * without the line break at the end) and its blank lines (`''`, a line of white space
 * included), and the code from the first line that is neither.
 * @param {string} text - The module
 * @returns {{ items: string[]; rest: string }}
 */
function splitImportBlock(text) {
	/** @type {string[]} */
	const items = [];
	let rest = text;
	while (rest !== '') {
		const eol = rest.indexOf('\n');
		const line = eol === -1 ? rest : rest.slice(0, eol);
		if (line.trim() === '') {
			items.push('');
			rest = eol === -1 ? '' : rest.slice(eol + 1);
			continue;
		}
		const statement = IMPORT_STATEMENT.exec(rest);
		if (!statement) break;
		items.push(statement[0].trimEnd());
		rest = rest.slice(statement[0].length);
	}
	return { items, rest };
}

/**
 * An import statement without the names that the code does not use.
 * @param {string} statement - The import statement
 * @param {string} code - The code below the imports
 * @param {ReadonlySet<string> | undefined} names - The names that the code reads, if it parses
 * @returns {string | undefined} The statement, or `undefined` when no name of it is used
 */
function pruneStatement(statement, code, names) {
	/** @param {string} name - A local name of the statement */
	const isUsed = (name) => names?.has(name) ?? isIdentifierUsed(code, name);
	const named = /^import\s*\{([^}]*)\}\s*from\s*('[^']*'|"[^"]*")\s*;?$/.exec(statement);
	if (named) {
		const specifiers = named[1]
			.split(',')
			.map((specifier) => specifier.trim())
			.filter((specifier) => specifier !== '');
		// The local name is what follows `as`, without an inline `type`. A specifier that
		// is not a plain identifier (a string name) is kept: it is not told whether it is used.
		const used = specifiers.filter((specifier) => {
			const local = (specifier.split(/\s+as\s+/).at(-1) ?? specifier).replace(
				/^type\s+/,
				'',
			);
			if (!/^[\w$]+$/.test(local)) return true;
			return specifier.startsWith('type ')
				? isIdentifierUsed(code, local)
				: isUsed(local);
		});
		if (used.length === specifiers.length) return statement;
		return used.length > 0
			? `import { ${used.join(', ')} } from ${named[2]};`
			: undefined;
	}
	const sole = /^import\s+([\w$]+)\s+from\s*(?:'[^']*'|"[^"]*")\s*;?$/.exec(statement);
	if (sole) return isUsed(sole[1]) ? statement : undefined;
	return statement;
}

/**
 * The group of a module path for `import-x/order` of `@d-zero/eslint-config`, in the order
 * that it asks for: the built-in modules (`node:fs`, `fs/promises`), the packages
 * (`kamado/jsx`, `@scope/pkg`), the parent directories (`../`), the siblings (`./`), and the
 * index. The index is only the four paths that `import-x` names (`.`, `./`, `./index`,
 * `./index.js`): `./index.tsx` is a sibling. The `@alias/**` of its `pathGroups` is not a
 * group of its own: the rule leaves the built-in and external types out of `pathGroups`, and
 * a path that starts with `@` is an external one, so it goes among the packages.
 * @param {string} spec - The module path of an import
 * @returns {0 | 1 | 2 | 3 | 4}
 */
function importGroupOf(spec) {
	if (spec.startsWith('node:') || builtinModules.includes(spec)) return 0;
	if (!spec.startsWith('.')) return 1;
	if (['.', './', './index', './index.js'].includes(spec)) return 4;
	return spec.startsWith('..') ? 2 : 3;
}

/**
 * The comparison of `alphabetize` of `import-x/order` (`asc`, case sensitive): the module
 * paths go a segment at a time, and a path that is the start of another one comes first.
 * The rule skips the first segment when both are `.` or `..` and differ, but those are in
 * different groups, so the paths that this compares never reach that case.
 * @param {string} a - A module path
 * @param {string} b - A module path
 * @returns {number}
 */
function compareImportPath(a, b) {
	const left = a.split('/');
	const right = b.split('/');
	for (let i = 0; i < Math.min(left.length, right.length); i++) {
		if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
	}
	return left.length === right.length ? 0 : left.length < right.length ? -1 : 1;
}

/**
 * The import lines in the order that `import-x/order` of `@d-zero/eslint-config` asks for
 * (see {@link importGroupOf} for the groups), one blank line between the groups. Inside a
 * group the module paths go in the alphabetical order of {@link compareImportPath}, and the
 * lines of one module keep the order they came in. The groups and the comparison are written
 * here as that rule works, and a spec lints the result with the rule itself, so that a
 * change of the rule shows. Only the paths that a converted module can import are told
 * apart: `import type`, `#` and `/` paths, and the `internal` type of a resolver are not.
 * @param {readonly { spec: string; line: string }[]} entries - The lines and their module paths
 * @returns {string[]} The lines, the blank ones between the groups included
 * @example
 * orderImports([
 * 	{ spec: './a.tsx', line: "import A from './a.tsx';" },
 * 	{ spec: '../z.tsx', line: "import Z from '../z.tsx';" },
 * 	{ spec: 'kamado/jsx', line: "import { html } from 'kamado/jsx';" },
 * ]);
 * // ["import { html } from 'kamado/jsx';", '', "import Z from '../z.tsx';", '', "import A from './a.tsx';"]
 */
export function orderImports(entries) {
	/** @type {string[]} */
	const out = [];
	for (let group = 0; group < 5; group++) {
		const lines = entries
			.filter(({ spec }) => importGroupOf(spec) === group)
			.toSorted((a, b) => compareImportPath(a.spec, b.spec))
			.map(({ line }) => line);
		if (lines.length === 0) continue;
		if (out.length > 0) out.push('');
		out.push(...lines);
	}
	return out;
}

/**
 * The condition of a Pug `if` as the left side of a `&&` in JSX, when it is a boolean
 * already: `!x`, a comparison, or such expressions joined by `&&` / `||`. Pug prints nothing
 * for `0` and `""`, while `0 && x` is `0` in JSX, so any other condition gets a `!!` from the
 * caller; for a boolean one the `!!` is no change, and the eslint rule
 * `no-extra-boolean-cast` reports it.
 * @param {string} source - The condition, an expression of JavaScript
 * @param {Parser} acorn - The parser
 * @returns {string | undefined} The condition to write before the `&&`, or `undefined` when it may not be a boolean
 * @example
 * booleanCondition('!options.hideOriginal', acorn); // '!options.hideOriginal'
 * booleanCondition('a === 1', acorn); // 'a === 1'
 * booleanCondition('a === 1 || b === 2', acorn); // '(a === 1 || b === 2)'
 * booleanCondition('items.length', acorn); // undefined
 */
export function booleanCondition(source, acorn) {
	let node;
	try {
		node = acorn.parseExpressionAt(`(${source})`, 0, { ecmaVersion: 'latest' });
	} catch {
		return;
	}
	const comparisons = new Set([
		'==',
		'===',
		'!=',
		'!==',
		'<',
		'<=',
		'>',
		'>=',
		'in',
		'instanceof',
	]);
	/** @param {any} n */
	const isBoolean = (n) =>
		(n.type === 'UnaryExpression' && n.operator === '!') ||
		(n.type === 'BinaryExpression' && comparisons.has(n.operator)) ||
		(n.type === 'LogicalExpression' &&
			(n.operator === '&&' || n.operator === '||') &&
			isBoolean(n.left) &&
			isBoolean(n.right));
	// The parser stops after the first expression: a source it did not read to the end (or
	// one that is wrapped in parentheses of its own) is left to the caller.
	if (node.end !== source.trimEnd().length + 1 || !isBoolean(node)) return;
	return node.type === 'LogicalExpression' ? `(${source})` : source;
}

/**
 * The expression with the `false` and the `null` of the branches of a condition
 * (`a ? "x" : false`, `a ? "x" : null`) written as `undefined`. Only the branches of the
 * condition itself: a `false` inside a call or an operator is another value (`a && "x"` is
 * left as it is). Pug leaves out an attribute whose value is `false` or `null` as it does
 * for `undefined`, and the types of a text prop take `undefined` only. For a boolean prop
 * (`keepFalse`) the `false` means something and stays: React writes neither a `null` nor an
 * `undefined`, so that one is still changed.
 * @param {string} source - An expression of JavaScript
 * @param {Parser} acorn - The parser
 * @param {{ keepFalse?: boolean }} [options] - `keepFalse`: leave the `false` as it is
 * @returns {string}
 * @example
 * omittedBranchesToUndefined('lang === "en" ? "_blank" : false', acorn);
 * // 'lang === "en" ? "_blank" : undefined'
 * omittedBranchesToUndefined('opens ? "noopener" : null', acorn);
 * // 'opens ? "noopener" : undefined'
 * omittedBranchesToUndefined('on ? "true" : false', acorn, { keepFalse: true });
 * // 'on ? "true" : false'
 */
export function omittedBranchesToUndefined(source, acorn, { keepFalse = false } = {}) {
	let node;
	try {
		node = acorn.parseExpressionAt(`(${source})`, 0, { ecmaVersion: 'latest' });
	} catch {
		return source;
	}
	/** @type {{ start: number; end: number }[]} */
	const literals = [];
	/** @param {any} n */
	const visit = (n) => {
		if (n.type !== 'ConditionalExpression') {
			return;
		}
		for (const branch of [n.consequent, n.alternate]) {
			// The `value` of a regular expression literal that the parser does not support is
			// `null` too: the text of the literal (`raw`) tells a `null` from it.
			if (
				branch.type === 'Literal' &&
				((!keepFalse && branch.value === false) || branch.raw === 'null')
			) {
				literals.push(branch);
			} else {
				visit(branch);
			}
		}
	};
	visit(node);
	let out = `(${source})`;
	for (const literal of literals.toSorted((a, b) => b.start - a.start)) {
		out = `${out.slice(0, literal.start)}undefined${out.slice(literal.end)}`;
	}
	return out.slice(1, -1);
}

/**
 * The keys that an object literal sets for certain (`{ lang, a: 1 }`). A spread inside, a
 * computed key, or anything that is not an object literal: none, as what it sets is not
 * known.
 * @param {string} source - An expression of JavaScript
 * @param {Parser} acorn - The parser
 * @returns {string[]}
 * @example
 * literalKeys('{ lang, a: 1 }', acorn); // ['lang', 'a']
 */
export function literalKeys(source, acorn) {
	let node;
	try {
		node = acorn.parseExpressionAt(`(${source})`, 0, { ecmaVersion: 'latest' });
	} catch {
		return [];
	}
	if (node.type !== 'ObjectExpression') {
		return [];
	}
	/** @type {string[]} */
	const keys = [];
	for (const p of node.properties) {
		if (p.type !== 'Property' || p.computed) {
			return [];
		}
		keys.push(p.key.type === 'Identifier' ? p.key.name : String(p.key.value));
	}
	return keys;
}

/**
 * The declaration file of what the converted pages use and `@types/react` does not have:
 * `static` of `<html static>` (a kamado extension) and `command` / `commandfor` (Invoker
 * Commands). The package ships no types of its own: the pages get these where they are. A
 * `@types/react` that has them itself would make the two declarations clash: delete the
 * file then.
 * @returns {string}
 * @example
 * jsxDeclarations().includes('commandfor'); // true
 */
export function jsxDeclarations() {
	return `// Types of what the converted pages use and @types/react does not have.
// \`<html static>\` is declared by \`kamado/jsx\` (peer \`@types/react\`).
// If a later @types/react declares command/commandfor itself, delete the clashing members.
import 'react';

declare module 'react' {
	// Invoker Commands: \`<button command="show-modal" commandfor="id">\`.
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	interface HTMLAttributes<T> {
		command?: string | undefined;
		commandfor?: string | undefined;
	}
}
`;
}
