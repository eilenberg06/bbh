import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import { TAILWIND_COLOURS, referenceOf } from './brand.ts';
import { checkCode, report } from './code.ts';

// The code check on what agents really write, against the finished fresh brand (Halde: primary
// #1f6f54, radius 0.3rem, flat, 150ms, Bricolage Grotesque / Figtree / Fira Code). No store, no server.

const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const logo = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');
const reference = referenceOf(draft, logo);
const check = (code: string, file = '') => checkCode(code, reference, file);
const texts = (code: string, file = '') => check(code, file).issues.map((issue) => issue.text);

describe('the reference', () => {
	it('reads the brand and Tailwind’s palette', () => {
		expect(reference.tokens.light.primary).toBe('#1f6f54');
		expect(reference.radius).toBeCloseTo(4.8);
		expect(reference.flat).toBe(true);
		expect(reference.duration).toBe(150);
		expect(TAILWIND_COLOURS['blue-500']).toMatch(/^#[0-9a-f]{6}$/);
		expect(Object.keys(TAILWIND_COLOURS).length).toBeGreaterThan(200);
	});
});

describe('what passes', () => {
	it('passes the button corners the design system names', () => {
		expect(texts('<button className="rounded-[var(--radius-button)] bg-primary text-primary-foreground">Borrow</button>')).toEqual([]);
	});

	it('passes token utilities, variants and opacity modifiers', () => {
		const code = `<div className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md rounded-lg shadow-sm border border-border duration-150 transition-colors ease-brand font-heading font-semibold text-sm">x</div>`;
		expect(texts(code)).toEqual([]);
	});

	it('passes currentColor, transparent, inherit, var() and overlays', () => {
		const code = `
			<svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" /></svg>
			<div className="bg-transparent text-current text-inherit bg-black/50" style={{ color: 'inherit', background: 'var(--card)' }} />
			<p style="color: currentColor; border-color: var(--border)">x</p>
			<style>.a { color: hsl(var(--primary)); background: oklch(from var(--primary) l c h); }</style>`;
		expect(texts(code)).toEqual([]);
	});

	it('passes white where it is a token’s value', () => {
		// Halde's card is pure white.
		expect(texts(`<div className="bg-white text-card-foreground border-black/10" style={{ background: '#fff' }} />`).filter((text) => !text.includes('measures'))).toEqual([]);
	});

	it('passes CSS that only defines the tokens as the brand has them', () => {
		const css = `:root {\n  --primary: oklch(0.486 0.088 166.23);\n  --radius: 0.3rem;\n  --duration: 150ms;\n}\n@theme inline {\n  --color-primary: var(--primary);\n  --radius-lg: var(--radius);\n}`;
		expect(texts(css, 'globals.css')).toEqual([]);
	});

	it('passes the logo pasted inline', () => {
		const inline = logo.replace('<svg ', '<svg className="h-8 w-auto" ');
		expect(texts(`export const Logo = () => (${inline});`)).toEqual([]);
		expect(texts(`<svg aria-label="Halde logo"><path fill="#1f6f54" /></svg>`)).toEqual([]);
	});

	it('does not read ids, links, comments or selectors as colours', () => {
		const code = `
			/* the old colour was #ff0000 */
			<a href="#faced">Jump</a>
			// TODO: #bad colour
			<style>#cafe { display: block; }</style>`;
		expect(texts(code)).toEqual([]);
	});

	it('says plainly when nothing is off brand', () => {
		expect(report(check('<button className="bg-primary text-primary-foreground">Go</button>'), 'Button.tsx')).toMatch(/^Nothing off brand found in Button\.tsx \(checked 2 classes/);
		expect(report(check('just words'))).toContain('nothing to check');
	});
});

describe('what is off brand', () => {
	it('names the brand colour written as a value, with the class to use', () => {
		const [issue] = texts(`<div className="bg-[#1e7052] p-4" />`);
		expect(texts(`<div className="dark:bg-[#1e7052]" />`)[0]).toContain('write `dark:bg-primary`');
		expect(issue).toBe('`bg-[#1e7052]` is the brand colour (primary): write `bg-primary`.');
	});

	it('reads hex, rgb, hsl and oklch in JSX styles, HTML styles and CSS', () => {
		const found = texts(`
			<div style={{ color: '#333', backgroundColor: 'rgb(31, 111, 84)' }} />
			<p style="border-color: hsl(30 10% 90%)">x</p>
			<style>.x { background: oklch(0.49 0.09 166); }</style>`);
		expect(found.filter((text) => !text.includes('measures'))).toHaveLength(4);
		expect(found[1]).toBe("`#333` is a grey of its own, not one of the brand's: write `var(--foreground)` / `text-foreground` (or the role muted-foreground).");
		expect(found[0]).toContain('`#333` on `rgb(31, 111, 84)` measures 2.08:1');
		expect(found[0]).toContain('use `color: var(--primary-foreground)`');
		expect(found[2]).toContain('is the brand colour (primary)');
		expect(found[3]).toContain('border');
		expect(found[4]).toContain('primary');
	});

	it('reports Tailwind palette colours with the nearest role', () => {
		const [issue] = texts(`<span className="text-gray-500">x</span>`);
		expect(issue).toBe("`text-gray-500` (Tailwind's palette) is a grey of its own, not one of the brand's: write `text-muted-foreground` (or `text-foreground`).");
		expect(texts(`<span className="text-emerald-800">x</span>`)[0]).toMatch(/^`text-emerald-800` \(Tailwind's palette\) is .*: write `text-primary`\.$/);
	});

	it('takes a colour that stands out and is near no role for the brand colour, keeping the variants', () => {
		expect(texts(`<button className="bg-indigo-600 hover:bg-indigo-500" />`)).toEqual([
			"`bg-indigo-600` (Tailwind's palette) is not a brand colour and no role is near it; a colour that stands out is the brand colour here (primary `#1f6f54`): write `bg-primary`.",
			"`hover:bg-indigo-500` (Tailwind's palette) is not a brand colour and no role is near it; a colour that stands out is the brand colour here (primary `#1f6f54`): write `hover:bg-primary/90`."
		]);
		expect(texts(`const accent = '#ff00aa';`)[0]).toContain('pick the role by its purpose');
		expect(texts(`<p className="text-gray-900">x</p>`)[0]).toContain('write `text-foreground`');
	});

	it('says which radius steps lie around a fixed radius', () => {
		expect(texts(`<div className="rounded-[12px]" />`)).toEqual([
			"`rounded-[12px]` is not a step of the brand's radius scale: `rounded-2xl` is 8.6 px, `rounded-full` a pill."
		]);
		expect(texts(`.card { border-radius: 6px; }`, 'card.css')[0]).toBe(
			"`border-radius: 6px` is not a step of the brand's radius scale: `rounded-lg` is 4.8 px (`var(--radius)`), `rounded-xl` is 6.7 px (`calc(var(--radius) * 1.4)`)."
		);
		expect(texts(`<div style={{ borderRadius: 999 }} className="rounded-full" />`)).toEqual([]);
		expect(texts(`<div className="rounded-3xl" />`)[0]).toContain("Tailwind's fixed 24 px");
	});

	it('reports shadows on a flat brand, durations and easing of its own', () => {
		const found = texts(`<div className="shadow-xl duration-300 ease-in-out" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.1)', transition: 'all 0.3s ease' }} />`);
		expect(found).toContain("`shadow-xl` is Tailwind's own shadow, not the brand's: this brand is flat (no shadows): drop it and separate with `border` and `bg-card`.");
		expect(found.some((text) => text.startsWith('`duration-300` is not the brand\'s duration (150ms)'))).toBe(true);
		expect(found.some((text) => text.startsWith('`ease-in-out` is not the brand\'s curve'))).toBe(true);
		expect(found.some((text) => text.startsWith('`box-shadow: 0 2px 8px rgba(0,0,0,0.1)` is a shadow of its own'))).toBe(true);
		expect(found.some((text) => text.startsWith("`transition: all 0.3s ease` is not the brand's motion"))).toBe(true);
		// The colour inside the shadow is the shadow's problem, not a second line.
		expect(found.filter((text) => text.includes('rgba(0,0,0,0.1)'))).toHaveLength(1);
	});

	it('reports fonts that are not the brand’s, and names the brand face when it is written out', () => {
		const found = texts(`<h1 className="font-['Inter'] font-serif" style={{ fontFamily: '"Figtree", sans-serif' }}>x</h1>`);
		expect(found.some((text) => text.includes('Inter is not one of the brand\'s faces'))).toBe(true);
		expect(found.some((text) => text.startsWith('`font-serif` is the reader\'s system serif'))).toBe(true);
		expect(found.some((text) => text.includes('names the brand face directly: write `var(--font-sans)`'))).toBe(true);
	});

	it('reports text that cannot be read on its background, light and dark', () => {
		const [issue] = texts(`<div className="bg-primary text-muted-foreground">x</div>`);
		expect(issue).toMatch(/^`text-muted-foreground` on `bg-primary` measures .*:1 in light and .*:1 in dark \(needs 4\.5:1\): use `text-primary-foreground`\.$/);
		expect(check(`<div className="bg-primary text-muted-foreground">x</div>`).issues[0].severity).toBe('must');
		// Large text needs 3:1 only; the same pair still fails.
		expect(texts(`<p className="bg-yellow-300 text-white text-3xl">x</p>`).some((text) => text.includes('needs 3:1'))).toBe(true);
	});

	it('says when a fixed white breaks in dark mode beside a role, and a dark-only pair', () => {
		expect(texts(`<div className="bg-white text-foreground" />`)).toEqual([
			'`text-foreground` on `bg-white` measures 1.04:1 in dark (needs 4.5:1): `bg-white` stays the same in dark mode while `text-foreground` changes; write `bg-card`, the role it equals, so both switch.'
		]);
		expect(texts(`<div className="bg-primary text-primary-foreground dark:bg-card" />`)[0]).toContain('use `dark:text-card-foreground`');
	});

	it('reads contrast in a CSS rule and in a JSX style', () => {
		expect(texts(`.b { color: var(--muted-foreground); background: var(--primary); }`, 'b.css')[0]).toContain('use `color: var(--primary-foreground)`');
		expect(texts(`<p style={{ color: '#999', background: '#fff' }}>x</p>`).some((text) => text.includes('measures'))).toBe(true);
	});

	it('reports tokens redefined with other values', () => {
		const [issue] = texts(`:root { --primary: #ff0000; --radius: 12px; }`, 'globals.css');
		expect(issue).toContain("redefines a brand role; the brand's primary is `#1f6f54`");
		expect(texts(`:root { --primary: #ff0000; --radius: 12px; }`, 'globals.css')[1]).toContain("redefines the brand's radius (0.3rem)");
	});

	it('reads cn(), cva() and @apply', () => {
		expect(texts(`className={cn('p-4', active && 'bg-blue-600')}`)[0]).toContain('`bg-blue-600`');
		expect(texts(`const button = cva('rounded-[6px]', { variants: { tone: { loud: 'bg-red-500' } } })`)).toHaveLength(2);
		expect(texts(`.btn { @apply bg-emerald-600 rounded-lg; }`, 'x.css')).toHaveLength(1);
	});

	it('groups the same line of advice and orders by how much it matters', () => {
		const out = report(check(`<div className="bg-[#1e7052] shadow-xl">\n<span className="bg-[#1e7052] text-gray-300">x</span>\n</div>`), 'Card.tsx');
		const lines = out.split('\n');
		expect(lines[0]).toMatch(/^4 things are off brand in Card\.tsx: 1 must be fixed/);
		expect(lines[1]).toMatch(/^1\. \[must\] line 2: `text-gray-300` on `bg-\[#1e7052\]`/);
		expect(lines[2]).toBe('2. [should] lines 1, 2: `bg-[#1e7052]` is the brand colour (primary): write `bg-primary`.');
		expect(lines.at(-1)).toBe('Fix these and run check_on_brand again until it is clean.');
	});

	it('does not throw on malformed input', () => {
		for (const code of ['<div className="', 'style={{ color: ', '{{{{', '#', 'rgb(', `.a { color: ; } }}} <svg`, '\u0000￿', 'x'.repeat(50_000), '`'.repeat(1000), 'className={cn(' + '('.repeat(500)])
			expect(() => check(code)).not.toThrow();
	});
});
