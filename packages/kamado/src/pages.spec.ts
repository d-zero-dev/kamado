import { beforeEach, describe, expect, test, vi } from 'vitest';

const corePages =
	vi.fn<(configPath: string, optionsJson: string) => { summary: string; map: string }>();

vi.mock('./native.js', () => ({
	native: () => ({ pages: corePages }),
}));

const { pages, pagesJson } = await import('./pages.js');

const MAP = JSON.stringify({
	version: 1,
	pages: [
		{
			url: '/about/',
			inputPath: '/s/src/about/index.html',
			outputPath: '/s/out/about/index.html',
			fileSlug: 'about',
			filePathStem: '/about/index',
			extension: '.html',
			depth: 1,
			parent: '/',
			virtual: false,
			meta: { title: 'About' },
		},
		{
			url: '/ext/',
			inputPath: null,
			outputPath: '/s/out/ext/index.html',
			fileSlug: 'ext',
			filePathStem: '/ext/index',
			extension: null,
			depth: 1,
			parent: '/',
			virtual: true,
			meta: { title: 'External' },
		},
	],
	warnings: ['a warning of the plan'],
});

/**
 * What the core answers for `map`: the list and, apart from it, its count and warnings.
 * @param map - The text of the list
 * @param count - How many pages it has
 * @param warnings - The warnings of the plan
 */
function answerOf(map: string, count: number, warnings: readonly string[] = []) {
	return { summary: JSON.stringify({ count, warnings }), map };
}

describe('pages', () => {
	beforeEach(() => {
		corePages.mockReset();
		corePages.mockReturnValue(answerOf(MAP, 2, ['a warning of the plan']));
	});

	test('returns the map the core wrote', async () => {
		const map = await pages('/s/kamado.config.jsonc');
		expect(map).toEqual(JSON.parse(MAP));
		expect(map.pages.map((p) => p.url)).toEqual(['/about/', '/ext/']);
		expect(map.pages[1]?.virtual).toBe(true);
		expect(map.warnings).toEqual(['a warning of the plan']);
	});

	test('asks the core for the config it was given and sends no option it was not given', async () => {
		await pages('/s/kamado.config.jsonc');
		expect(corePages).toHaveBeenCalledExactlyOnceWith('/s/kamado.config.jsonc', '{}');
	});

	test('sends the options as JSON', async () => {
		await pages('/s/kamado.config.jsonc', { incremental: true, cacheDir: '/tmp/c' });
		expect(corePages).toHaveBeenCalledExactlyOnceWith(
			'/s/kamado.config.jsonc',
			'{"incremental":true,"cacheDir":"/tmp/c"}',
		);
	});

	test('refuses a key that pages does not take before the core is called', async () => {
		await expect(
			pages('/s/kamado.config.jsonc', { targets: ['src/**'] } as never),
		).rejects.toThrow('unknown option: targets');
		expect(corePages).not.toHaveBeenCalled();
	});

	test('refuses a typo of a key before the core is called', async () => {
		await expect(
			pages('/s/kamado.config.jsonc', { typo: true } as never),
		).rejects.toThrow('unknown option: typo');
		expect(corePages).not.toHaveBeenCalled();
	});

	test('an error of the core is the error of the call', async () => {
		corePages.mockImplementation(() => {
			throw new Error('cannot read pages.overrides /s/missing.json');
		});
		await expect(pages('/s/kamado.config.jsonc')).rejects.toThrow(
			'cannot read pages.overrides /s/missing.json',
		);
	});
});

describe('pagesJson', () => {
	beforeEach(() => {
		corePages.mockReset();
		corePages.mockReturnValue(answerOf(MAP, 2, ['a warning of the plan']));
	});

	test('gives the text of the core as it is', () => {
		expect(pagesJson('/s/kamado.config.jsonc', { incremental: false }).text).toBe(MAP);
		expect(corePages).toHaveBeenCalledExactlyOnceWith(
			'/s/kamado.config.jsonc',
			'{"incremental":false}',
		);
	});

	test('takes the count and the warnings from the summary of the core, and does not read the list', () => {
		// The list is not JSON on purpose: a reader of it would throw.
		corePages.mockReturnValue(answerOf('not json', 3, ['w1', 'w2']));
		expect(pagesJson('/s/kamado.config.jsonc')).toEqual({
			text: 'not json',
			count: 3,
			warnings: ['w1', 'w2'],
		});
	});

	test('a list without pages and without warnings', () => {
		corePages.mockReturnValue(answerOf('{"version":1,"pages":[],"warnings":[]}', 0, []));
		expect(pagesJson('/s/kamado.config.jsonc')).toEqual({
			text: '{"version":1,"pages":[],"warnings":[]}',
			count: 0,
			warnings: [],
		});
	});

	test('a summary that is not JSON is an error of the call, not a count of nothing', () => {
		corePages.mockReturnValue({ summary: 'not json', map: MAP });
		expect(() => pagesJson('/s/kamado.config.jsonc')).toThrow(SyntaxError);
	});

	test('an addon that answers with a string, as another build does, is said to be one', () => {
		corePages.mockReturnValue(MAP as unknown as { summary: string; map: string });
		expect(() => pagesJson('/s/kamado.config.jsonc')).toThrow(
			'it is not the build of this package',
		);
	});

	test('the two pages and the warning of the list are what the summary tells', () => {
		const list = pagesJson('/s/kamado.config.jsonc');
		expect(list.text).toBe(MAP);
		expect(list.count).toBe(JSON.parse(MAP).pages.length);
		expect(list.warnings).toEqual(JSON.parse(MAP).warnings);
	});
});
