/**
 * The lint rules that are for this repository alone. A rule for the sites of users belongs to
 * `@kamado-io/oxlint`, and one for every repository to `@d-zero/oxlint-plugin`.
 */

/** The functions of Vitest that take a name, what they run (or options), and a limit. */
const TESTS = new Set(['describe', 'it', 'suite', 'test']);

/** The functions of Vitest that take what they run, and a limit. */
const HOOKS = new Set([
	'afterAll',
	'afterEach',
	'aroundAll',
	'aroundEach',
	'beforeAll',
	'beforeEach',
	'onTestFailed',
	'onTestFinished',
]);

/** What a test runs. */
const FUNCTIONS = new Set([
	'ArrowFunctionExpression',
	'FunctionDeclaration',
	'FunctionExpression',
]);

/**
 * The name that what is called starts with: `test` of `test.skipIf(x)('name', run)`.
 * @param node - What is called
 */
function nameOf(node) {
	switch (node.type) {
		case 'Identifier': {
			return node.name;
		}
		case 'MemberExpression': {
			return nameOf(node.object);
		}
		case 'CallExpression': {
			return nameOf(node.callee);
		}
		case 'TaggedTemplateExpression': {
			return nameOf(node.tag);
		}
		default: {
			return '';
		}
	}
}

/**
 * What a name stands for, when it is a function or a constant of the same file; the node itself
 * otherwise.
 * @param node - An argument of a call
 * @param context - The context of the rule
 */
function valueOf(node, context) {
	if (node?.type === 'TSAsExpression' || node?.type === 'TSSatisfiesExpression') {
		return valueOf(node.expression, context);
	}
	if (node?.type !== 'Identifier') {
		return node;
	}
	for (
		let scope = context.sourceCode.getScope(node);
		scope !== null;
		scope = scope.upper
	) {
		const definition = scope.set.get(node.name)?.defs[0];
		if (definition !== undefined) {
			const { type, init } = definition.node;
			return type === 'VariableDeclarator' && init && init.type !== 'Identifier'
				? valueOf(init, context)
				: definition.node;
		}
	}
	return node;
}

/**
 * The property of an object that has one of the names, also when the object spreads it in.
 * @param object - The object
 * @param names - The names
 * @param context - The context of the rule
 */
function propertyOf(object, names, context) {
	return object.properties.find((property) => {
		if (property.type === 'SpreadElement') {
			const spread = valueOf(property.argument, context);
			return (
				spread.type === 'ObjectExpression' &&
				propertyOf(spread, names, context) !== undefined
			);
		}
		return names.includes(property.key.name ?? property.key.value);
	});
}

/**
 * What gives a test or a hook a limit of its own, if anything does.
 * @param call - The call of a function
 * @param context - The context of the rule
 */
function ownTimeout(call, context) {
	const [first, second, third] = call.arguments;
	const name = nameOf(call.callee);
	if (HOOKS.has(name)) {
		return second;
	}
	if (name === 'vi' && call.callee.property?.name === 'setConfig') {
		const config = valueOf(first, context);
		return config?.type === 'ObjectExpression'
			? propertyOf(config, ['testTimeout', 'hookTimeout'], context)
			: undefined;
	}
	if (!TESTS.has(name)) {
		return;
	}
	const options = valueOf(second, context);
	if (options?.type === 'ObjectExpression') {
		// Reported where the call is, and not where the options are written.
		return propertyOf(options, ['timeout'], context) && second;
	}
	return FUNCTIONS.has(valueOf(third, context)?.type) ? undefined : third;
}

export default {
	meta: { name: 'repo' },
	rules: {
		'no-test-timeout': {
			create(context) {
				return {
					CallExpression(node) {
						const timeout = ownTimeout(node, context);
						if (timeout) {
							context.report({
								node: timeout,
								message:
									'Remove this limit: the one of every test and hook is in vitest.config.ts. A limit that is close to what a test takes is what a loaded machine exceeds.',
							});
						}
					},
				};
			},
		},
	},
};
