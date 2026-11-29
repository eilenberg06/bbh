import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PREFIX, inlineLogo, toneOf } from './logo.ts';

/** The logo made ready for the React component: checked, sized, renamed, and in one colour. */

const halde = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');

describe('inlineLogo', () => {
	it('refuses a logo with a script or an outside reference', () => {
		expect(inlineLogo('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')).toBeUndefined();
		expect(
			inlineLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4" onclick="x()"/></svg>')
		).toBeUndefined();
		expect(
			inlineLogo('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a.png"/></svg>')
		).toBeUndefined();
		expect(inlineLogo('not a logo')).toBeUndefined();
	});

	it('sizes the root to its box and keeps the view box', () => {
		const logo = inlineLogo(halde)!;
		const root = logo.color.match(/<svg[^>]*>/)![0];
		expect(root).toContain('viewBox="0 0 1024 688"');
		expect(root).toContain('width="100%"');
		expect(root).not.toContain('width="1024"');
		expect(root).toContain('aria-hidden="true"');
		expect(logo.ratio).toBeCloseTo(1024 / 688, 3);
	});

	it('makes a view box from width and height when there is none', () => {
		const logo = inlineLogo('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>')!;
		expect(logo.color).toContain('viewBox="0 0 40 20"');
		expect(logo.ratio).toBe(2);
	});

	it('renames ids, classes and their references, and nothing else', () => {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop stop-color="#fff"/></linearGradient></defs><style>.cls-1{fill:#fff}#g{opacity:1}</style><rect class="cls-1" fill="url(#g)" width="10" height="10"/><use href="#g"/></svg>`;
		const { color } = inlineLogo(svg)!;
		expect(color).toContain(`id="${PREFIX}g"`);
		expect(color).toContain(`url(#${PREFIX}g)`);
		expect(color).toContain(`href="#${PREFIX}g"`);
		expect(color).toContain(`class="${PREFIX}cls-1"`);
		expect(color).toContain(`.${PREFIX}cls-1{fill:#fff}`);
		expect(color).toContain(`#${PREFIX}g{opacity:1}`);
	});

	it('paints the one-colour version in currentColor and leaves white out', () => {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect fill="#ffffff" width="10" height="10"/><path fill="#123456" stroke="red" d="M0 0h5v5z"/><circle style="fill:#00ff00;stroke:none" r="2"/></svg>`;
		const { mono } = inlineLogo(svg)!;
		expect(mono).toContain('fill="none" width="10"');
		expect(mono).toContain('fill="currentColor" stroke="currentColor"');
		expect(mono).toContain('style="fill:currentColor;stroke:none"');
		// Shapes without a fill inherit it from the root.
		expect(mono).toMatch(/^<svg fill="currentColor"/);
	});

	it('keeps the Halde drawing whole', () => {
		const logo = inlineLogo(halde)!;
		expect(logo.color.match(/<path/g)?.length).toBe(halde.match(/<path/g)?.length);
		expect(logo.color).not.toMatch(/\sid="\d+"/);
		expect(logo.mono).not.toMatch(/fill="#/);
	});
});

describe('toneOf', () => {
	it('tells a dark logo from a light one', () => {
		expect(toneOf(halde)).toBe('dark');
		expect(toneOf('<svg><rect fill="#fafafa"/><rect fill="#ffffff"/></svg>')).toBe('light');
		expect(toneOf('<svg><rect fill="#e11e28"/></svg>')).toBe('mixed');
		expect(toneOf('<svg><rect/></svg>')).toBe('dark');
	});
});

describe('a logo that sets the name itself', () => {
	it('is marked named, so the components do not set the name beside it again', () => {
		const lockup =
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 48"><circle cx="24" cy="24" r="18" fill="#B4472B"/><text x="52" y="31" font-size="22">Lumen &amp; Rye</text></svg>';
		expect(inlineLogo(lockup, 'Lumen & Rye')?.named).toBe(true);
		const mark = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="18" fill="#B4472B"/></svg>';
		expect(inlineLogo(mark, 'Lumen & Rye')?.named).toBe(false);
	});
});

describe('the logo components put the drawing in as a picture', () => {
	it('never as markup: no innerHTML, v-html, {@html} or dangerouslySetInnerHTML, a data: address instead', () => {
		for (const file of [
			'src/lib/server/exports/react/templates/brand-logo.tsx.txt',
			'src/lib/server/exports/frameworks/svelte/brand-logo.svelte.txt',
			'src/lib/server/exports/frameworks/vue/BrandLogo.vue.txt',
			'src/lib/server/exports/frameworks/html/brand-logo.js.txt'
		]) {
			const code = readFileSync(file, 'utf8');
			expect(code, file).not.toMatch(/innerHTML|v-html|\{@html|dangerouslySetInnerHTML/);
			expect(code, file).toContain('data:image/svg+xml;charset=utf-8,');
		}
	});
});
