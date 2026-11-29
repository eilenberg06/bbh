import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import { contextOf } from '../../index.ts';
import { brandCss } from './css.ts';
import { logoScript } from './logo.ts';
import { componentsPage } from './page.ts';

enterBrand();

/** The framework-free exports for the fixture brand (Halde), for a brand with nothing decided, and for hostile words. */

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

describe('brand.css', () => {
	it('carries the tokens light and dark, with hex for old browsers, and loads the fonts first', async () => {
		const css = await brandCss(context);
		const firstRule = css.replace(/\/\*[\s\S]*?\*\//, '').trim();
		expect(firstRule.startsWith('@import url("https://fonts.googleapis.com/css2?family=Bricolage+Grotesque')).toBe(true);
		expect(css).toContain(`--primary: ${draft.chosen.colors!.light.primary};`);
		expect(css).toContain(`--primary: ${draft.chosen.colors!.dark.primary};`);
		expect(css).toMatch(/@supports not \(color: oklch\(0 0 0\)\)[\s\S]*--primary: #[0-9a-f]{6};/);
		expect(css).toContain('--font-heading: "Bricolage Grotesque"');
		expect(css).toContain(`--radius: ${draft.chosen.roundness!.radius};`);
		for (const name of ['.brand-button', '.brand-badge', '.brand-card', '.brand-input', '.brand-label', '.brand-separator', '.brand-hero'])
			expect(css).toContain(`${name} {`);
		// Braces balance: the file parses as one stylesheet.
		expect(css.split('{').length).toBe(css.split('}').length);
	});

	it('works with nothing decided and says so', async () => {
		const css = await brandCss(contextOf(empty, origin, undefined, fetch));
		expect(css).toContain('Not decided yet, so still the shadcn default: fonts, colors, roundness, surface, motion.');
		expect(css).toContain('--primary: oklch(0.205 0 0);');
	});
});

describe('brand-logo.js', () => {
	it('defines the element once, with the checked drawing and the name as data', () => {
		const js = logoScript(context);
		expect(js).toContain('customElements.define("brand-logo", BrandLogo)');
		expect(js).toContain('const NAME = "Halde";');
		expect(js).toMatch(/const LOGO = \{\n {2}"color": "\\u003csvg/);
		expect(js).not.toMatch(/__LOGO__|__NAME__|__TITLE__/);
		// It is a classic script: it parses as one.
		expect(() => new Function(js)).not.toThrow();
	});

	it('shows the name without a logo, and keeps hostile names as data', () => {
		const js = logoScript(contextOf({ ...empty, name: 'Evil */ </script><script>alert(1)</script>' }, origin, undefined, fetch));
		expect(js).toContain('const LOGO = null;');
		expect(js).not.toContain('</script><script>alert');
		// The name in the comment at the top cannot end the comment.
		expect(js.split('\n')[1]).not.toMatch(/Evil \*\//);
		expect(() => new Function(js)).not.toThrow();
	});
});

describe('components.html', () => {
	it('is one page with the CSS and the element inside, in the brand words', async () => {
		const html = await componentsPage(context);
		expect(html.startsWith('<!doctype html>')).toBe(true);
		expect(html).toContain('<title>Halde components</title>');
		expect(html).toContain('.brand-button {');
		expect(html).toContain('customElements.define("brand-logo"');
		expect(html).toContain('Your cellar is full enough.');
		expect(html).toContain('>Borrow properly</button>');
		expect(html).toContain('&lt;button class=&quot;brand-button&quot;');
		for (const id of ['colors', 'type', 'logo', 'buttons', 'badges', 'fields', 'card', 'hero', 'features', 'pricing', 'sign-in', 'footer'])
			expect(html).toContain(`<section id="${id}"`);
		// No link to anything it needs: it opens from the disk.
		const markup = html.replace(/<(style|script)>[\s\S]*?<\/\1>/g, '');
		expect(markup).not.toMatch(/<link[^>]+stylesheet/);
		expect(markup).not.toMatch(/<script[^>]+src=/);
	});

	it('escapes the brand words and leaves out what a brand has not decided', async () => {
		const hostile: Draft = { ...empty, name: '<img src=x onerror=alert(1)>', idea: '"><script>alert(2)</script>' };
		const html = await componentsPage(contextOf(hostile, origin, undefined, fetch));
		expect(html).not.toContain('<img src=x');
		expect(html).not.toContain('<script>alert(2)');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
		expect(html).not.toContain('<section id="features"');
		expect(html).not.toContain('<section id="badges"');
	});
});
