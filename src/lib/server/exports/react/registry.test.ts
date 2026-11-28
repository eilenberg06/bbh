import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import { contextOf } from '../index.ts';
import { ITEMS, registryIndex, registryOf } from './registry.ts';

enterBrand();

/** The React registry for the finished fixture brand (Halde), and for a brand with nothing decided. */

const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const svg = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');
const origin = 'https://brand.example';
const logo = { logo: { n: 1, subject: 'a drill' }, svg } as never;
const context = contextOf(draft, origin, logo, fetch);

describe('registryOf', () => {
	const { items } = registryOf(context);

	it('has every item under its stable name, valid for shadcn', () => {
		expect(Object.keys(items).sort()).toEqual([...ITEMS].sort());
		for (const name of ITEMS) {
			expect(items[name].name).toBe(name);
			expect(items[name].$schema).toBe('https://ui.shadcn.com/schema/registry-item.json');
			for (const file of items[name].files ?? []) {
				expect(file.target).toMatch(/^@(components|lib)\//);
				expect(file.content.length).toBeGreaterThan(100);
			}
		}
	});

	it('names its own items by absolute address and shadcn components by name', () => {
		for (const name of ITEMS)
			for (const dependency of items[name].registryDependencies)
				expect(dependency.startsWith(`${origin}/b/test/brand/export/`) || /^[a-z-]+$/.test(dependency)).toBe(true);
		expect(items['brand-hero'].registryDependencies).toEqual([
			'badge',
			'button',
			`${origin}/b/test/brand/export/r/brand-theme.json`,
			`${origin}/b/test/brand/export/r/brand-content.json`,
			`${origin}/b/test/brand/export/r/brand-logo.json`
		]);
		expect(items['brand-theme'].registryDependencies).toContain(`${origin}/b/test/brand/export/font-heading.json`);
	});

	it('sets the components in the brand words', () => {
		const words = items['brand-content'].files![0].content;
		expect(words).toContain('"headline": "Your cellar is full enough."');
		expect(words).toContain('"action": "Borrow properly"');
		expect(words).toContain('"value": "Serviced"');
		expect(words).toContain('"eyebrow": "Serviced · Sturdy · Unfussy"');
	});

	it('inlines the logo only in the logo component', () => {
		expect(items['brand-logo'].files![0].content).toContain('const LOGO: Logo | null = {');
		expect(items['brand-logo'].files![0].content).not.toContain('__LOGO__');
		for (const name of ITEMS.filter((n) => n !== 'brand-logo'))
			for (const file of items[name].files ?? []) expect(file.content).not.toContain('dangerouslySetInnerHTML');
	});

	it('works for a brand with nothing decided and no logo', () => {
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
		const { items: bare } = registryOf(contextOf(empty, origin, undefined, fetch));
		expect(bare['brand-logo'].files![0].content).toContain('const LOGO: Logo | null = null');
		const words = bare['brand-content'].files![0].content;
		expect(words).toContain('"headline": "A night train between Hamburg and Oslo."');
		expect(words).toContain('"values": []');
	});
});

describe('registryIndex', () => {
	it('lists every item without the file contents', () => {
		const index = registryIndex(context, registryOf(context));
		expect(index.name).toBe('halde');
		expect(index.homepage).toBe(`${origin}/b/test/kit`);
		expect(index.items.map((i) => i.name)).toEqual([...ITEMS]);
		expect(JSON.stringify(index)).not.toContain('"content"');
	});
});
