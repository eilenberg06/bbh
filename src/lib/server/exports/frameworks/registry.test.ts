import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import { contextOf, exporterFor } from '../index.ts';
import { ITEMS as REACT_ITEMS } from '../react/registry.ts';
import { ITEMS, registryIndex, registryOf, standardComponents, type Framework } from './registry.ts';
import { SVELTE } from './svelte.ts';
import { VUE } from './vue.ts';

enterBrand();

/** The Svelte and Vue registries for the finished fixture brand (Halde), and for a brand with nothing decided. */

const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const svg = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');
const origin = 'https://brand.example';
const logo = { logo: { n: 1, subject: 'a drill' }, svg } as never;
const context = contextOf(draft, origin, logo, fetch);

const empty: Draft = {
	name: 'Nordlicht',
	idea: 'A night train between Hamburg and Oslo.',
	material: '',
	createdAt: '2026-01-01T00:00:00.000Z',
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: []
};

describe.each([
	['svelte', SVELTE],
	['vue', VUE]
] as [string, Framework][])('%s registry', (id, framework) => {
	it('has the React registry items under the same names, served by exporterFor', async () => {
		const { items } = await registryOf(framework, context);
		expect([...ITEMS]).toEqual([...REACT_ITEMS]);
		expect(Object.keys(items).sort()).toEqual([...ITEMS].sort());
		for (const name of ITEMS) {
			expect(items[name].name).toBe(name);
			expect(items[name].$schema).toBe(framework.itemSchema);
			expect(exporterFor(`${id}/${name}.json`)?.file).toBe(`${id}/${name}.json`);
		}
		expect(exporterFor(`${id}/registry.json`)).toBeDefined();
		expect(exporterFor(`${id}.zip`)).toBeDefined();
	});

	it("names its own items by absolute address and the port's components by name", async () => {
		const { items } = await registryOf(framework, context);
		for (const name of ITEMS)
			for (const dependency of items[name].registryDependencies)
				expect(dependency.startsWith(`${origin}/b/test/brand/export/`) || /^[a-z-]+$/.test(dependency)).toBe(true);
		expect(items['brand-hero'].registryDependencies).toEqual([
			'badge',
			'button',
			`${origin}/b/test/brand/export/${id}/brand-theme.json`,
			`${origin}/b/test/brand/export/${id}/brand-content.json`,
			`${origin}/b/test/brand/export/${id}/brand-logo.json`
		]);
		// The fonts: the shared registry:font items where the CLI reads them, else in the theme itself.
		if (framework.fontItems) expect(items['brand-theme'].registryDependencies).toContain(`${origin}/b/test/brand/export/font-heading.json`);
		else {
			expect(items['brand-theme'].registryDependencies).toEqual([]);
			expect(items['brand-theme'].dependencies).toContain('@fontsource-variable/bricolage-grotesque');
			expect(items['brand-theme'].css).toHaveProperty(['@import "@fontsource-variable/figtree"']);
			expect((items['brand-theme'].cssVars as { theme: Record<string, string> }).theme['--font-heading']).toContain('Bricolage Grotesque Variable');
		}
		expect(items['brand-theme'].css).toHaveProperty(['@layer base', 'h1, h2, h3, h4, h5, h6']);
		expect(items['brand-theme'].type).toBe('registry:theme');
		expect(items['brand-hero'].meta?.install).toBe(
			`${framework.cli} ${origin}/b/test/brand/export/${id}/brand-theme.json ${origin}/b/test/brand/export/${id}/brand-hero.json`
		);
	});

	it('sets the components in the brand words', async () => {
		const { items } = await registryOf(framework, context);
		const words = items['brand-content'].files![0].content;
		expect(words).toContain('"headline": "Your cellar is full enough."');
		expect(words).toContain('"eyebrow": "Serviced · Sturdy · Unfussy"');
	});

	it('inlines the checked logo only in the logo component, with nothing that could close its script', async () => {
		const { items } = await registryOf(framework, context);
		const code = items['brand-logo'].files![0].content;
		expect(code).toContain('const LOGO: Logo | null = {');
		expect(code).not.toContain('__LOGO__');
		const value = code.slice(code.indexOf('const LOGO'), code.indexOf('</script>'));
		expect(value).not.toMatch(/<\//);
		expect(value).toContain('\\u003csvg');
		for (const name of ITEMS.filter((n) => n !== 'brand-logo'))
			for (const file of items[name].files ?? []) expect(file.content).not.toMatch(/v-html|\{@html/);
	});

	it('works for a brand with nothing decided and no logo', async () => {
		const { items } = await registryOf(framework, contextOf(empty, origin, undefined, fetch));
		expect(items['brand-logo'].files![0].content).toContain('const LOGO: Logo | null = null');
		expect(items['brand-content'].files![0].content).toContain('"values": []');
		expect(items['brand-theme'].docs).toContain('Not decided yet');
	});

	it('lists every item in the index without the file contents', async () => {
		const registry = await registryOf(framework, context);
		const index = registryIndex(framework, context, registry);
		expect(index.$schema).toBe(framework.registrySchema);
		expect(index.name).toBe('halde');
		expect(index.items.map((i) => i.name)).toEqual([...ITEMS]);
		expect(JSON.stringify(index)).not.toContain('"content"');
		for (const item of index.items) for (const file of item.files ?? []) expect(file.path).toMatch(/^src\/(lib|components)\//);
		expect(standardComponents(registry)).toEqual(['badge', 'button', 'card', 'input', 'label', 'separator']);
	});
});

describe('svelte files', () => {
	it('are written with the CLI placeholders and land under $lib', async () => {
		const { items } = await registryOf(SVELTE, context);
		const hero = items['brand-hero'].files![0];
		expect(hero).toEqual({
			path: 'src/lib/components/brand/brand-hero.svelte',
			type: 'registry:component',
			target: 'brand/brand-hero.svelte',
			content: expect.any(String)
		});
		expect(hero.content).toContain('from "$UI$/button/index.js"');
		expect(hero.content).toContain('from "$COMPONENTS$/brand/brand-logo.svelte"');
		expect(items['brand-content'].files![0]).toMatchObject({ type: 'registry:lib', target: 'brand-content.ts' });
		expect(SVELTE.projectPath(hero)).toBe('src/lib/components/brand/brand-hero.svelte');
		expect(SVELTE.projectContent(hero.content)).toContain('from "$lib/components/ui/button/index.js"');
		expect(SVELTE.projectContent(hero.content)).not.toMatch(/\$[A-Z]+\$/);
	});
});

describe('vue files', () => {
	it('are placed by their path and import through @/', async () => {
		const { items } = await registryOf(VUE, context);
		const hero = items['brand-hero'].files![0];
		expect(hero).toEqual({ path: 'components/brand/BrandHero.vue', type: 'registry:component', content: expect.any(String) });
		expect(hero.content).toContain('import BrandLogo from "@/components/brand/BrandLogo.vue"');
		expect(items['brand-content'].files![0]).toMatchObject({ path: 'lib/brand-content.ts', type: 'registry:lib' });
		expect(VUE.component('brand-kitchen-sink')).toBe('BrandKitchenSink');
	});
});
