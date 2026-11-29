import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOKENS, type Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { cmykOf, colourSheet, contrastOf, cssOf, familyOf, formatsOf, legibleOn, levelOf, tailwindOf } from './sheet.ts';

const fresh = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

describe('formatsOf', () => {
	it('gives every format of an sRGB colour, agreeing with each other', () => {
		const f = formatsOf('#1F6F54');
		expect(f.hex).toBe('#1F6F54');
		expect(f.rgb).toBe('rgb(31 111 84)');
		expect(f.hsl).toBe('hsl(160 56% 28%)');
		expect(f.oklch).toMatch(/^oklch\(0\.\d+ 0\.\d+ \d+(\.\d+)?\)$/);
		expect(f.cmyk).toBe('cmyk(72% 0% 24% 56%)');
	});

	it('keeps the palette’s own OKLCH and maps a colour outside sRGB into it', () => {
		const f = formatsOf('oklch(0.7 0.4 150)');
		expect(f.oklch).toBe('oklch(0.7 0.4 150)');
		expect(f.hex).toMatch(/^#[0-9A-F]{6}$/);
		const [r, g, b] = f.rgb.match(/\d+/g)!.map(Number);
		expect(Math.max(r, g, b)).toBeLessThanOrEqual(255);
		expect(g).toBeGreaterThan(r);
	});

	it('writes white, black and greys without a hue', () => {
		expect(formatsOf('oklch(1 0 0)').hex).toBe('#FFFFFF');
		expect(formatsOf('#000').cmyk).toBe('cmyk(0% 0% 0% 100%)');
		expect(formatsOf('#808080').hsl).toBe('hsl(0 0% 50%)');
	});
});

describe('cmykOf', () => {
	it('uses the plain formula', () => {
		expect(cmykOf(1, 0, 0)).toBe('cmyk(0% 100% 100% 0%)');
		expect(cmykOf(1, 1, 1)).toBe('cmyk(0% 0% 0% 0%)');
	});
});

describe('contrast', () => {
	it('measures black on white as 21 to 1, and sorts ratios into levels', () => {
		expect(contrastOf('#000', '#fff')).toBe(21);
		expect(levelOf(7)).toBe('AAA');
		expect(levelOf(4.5)).toBe('AA');
		expect(levelOf(3.2)).toBe('large');
		expect(levelOf(2.9)).toBe('fail');
	});
});

describe('familyOf', () => {
	it('names hues and tinted greys in plain words', () => {
		expect(familyOf('#2E8B2E')).toBe('green');
		expect(familyOf('#1F6F54')).toBe('teal');
		expect(familyOf('oklch(0.985 0.004 68)')).toBe('white');
		expect(familyOf('oklch(0.955 0.018 196.23)')).toBe('pale teal');
		expect(familyOf('oklch(0.5 0.026 68)')).toBe('warm grey');
		expect(familyOf('oklch(0.5 0 0)')).toBe('grey');
		expect(familyOf('#B4472B')).toBe('red');
	});
});

describe('colourSheet', () => {
	it('is undefined before colours are decided', () => {
		const draft = structuredClone(fresh);
		delete draft.chosen.colors;
		expect(colourSheet(draft)).toBeUndefined();
	});

	const sheet = colourSheet(fresh)!;

	it('shows the brand colour first, and no colour twice', () => {
		expect(sheet.brand[0].token).toBe('primary');
		expect(sheet.brand[0].name).toBe('Brand colour');
		const hexes = sheet.brand.map((colour) => colour.light.hex);
		expect(new Set(hexes).size).toBe(hexes.length);
		expect(sheet.brand.every((colour) => colour.light.css === fresh.chosen.colors!.light[colour.token])).toBe(true);
		expect(sheet.brand.every((colour) => colour.dark.css === fresh.chosen.colors!.dark[colour.token])).toBe(true);
	});

	it('lists every role once, in both modes', () => {
		const tokens = sheet.roles.flatMap((group) => group.roles.map((role) => role.token));
		expect([...tokens].sort()).toEqual([...TOKENS].sort());
	});

	it('measures the text pairs, agreeing with the palette’s own checks', () => {
		for (const mode of ['light', 'dark'] as const) {
			for (const check of fresh.chosen.colors!.checks.filter((c) => c.mode === mode)) {
				const pair = sheet.pairs[mode].find((p) => p.text === check.text && p.on === check.on);
				if (pair) expect(Math.abs(pair.ratio - check.ratio)).toBeLessThan(0.02);
			}
			// Text on the error colour: white in light, the page colour in dark, as the button sets it.
			const white = sheet.pairs[mode].find((p) => p.text === 'white')!;
			expect(white.textCss).toBe(mode === 'light' ? '#ffffff' : fresh.chosen.colors!.dark.background);
		}
	});

	it('gives shares that add up to one, largest first, the background leading', () => {
		const total = sheet.shares.reduce((sum, share) => sum + share.share, 0);
		expect(total).toBeCloseTo(1, 6);
		expect(sheet.shares[0].tokens).toContain('background');
		for (let i = 1; i < sheet.shares.length; i++) expect(sheet.shares[i].share).toBeLessThanOrEqual(sheet.shares[i - 1].share);
	});

	it('writes CSS and Tailwind with every role in light and dark', () => {
		const palette = fresh.chosen.colors!;
		const css = cssOf('Halde', palette);
		const tw = tailwindOf('Halde', palette);
		for (const token of TOKENS) {
			expect(css).toContain(`--${token}: ${palette.light[token]};`);
			expect(css).toContain(`--${token}: ${palette.dark[token]};`);
			expect(tw).toContain(`--color-${token}: var(--${token});`);
		}
		expect(css).toContain('.dark {');
		expect(tw).toContain('@theme inline {');
	});

	it('says a generated palette was generated, with the reason it was picked', () => {
		expect(sheet.origin.from).toBe('generated');
		expect(sheet.title).toBe(fresh.reasons.colors!.title);
		expect(sheet.origin.sources).toEqual([]);
	});

	it('shows the colours of the sources a captured palette was read from, and only real colours', () => {
		const draft: Draft = structuredClone(fresh);
		draft.origins = { colors: { from: 'captured', sources: ['s1'], confidence: 0.8, note: 'Buttons and links on the site' } };
		const sources = [
			{
				id: 's1',
				kind: 'website',
				name: 'lumen-rye.example',
				addedAt: '',
				status: 'read',
				extract: {
					summary: '',
					notes: [],
					colors: [
						{ hex: '#b4472b', share: 0.12, where: 'buttons' },
						{ hex: 'red;background:url(x)', share: 0.1, where: 'nowhere' }
					]
				}
			}
		] satisfies Source[];
		const captured = colourSheet(draft, sources)!;
		expect(captured.origin.from).toBe('captured');
		expect(captured.origin.confidence).toBe(0.8);
		expect(captured.origin.sources[0].colors).toEqual([{ hex: '#B4472B', share: 0.12, where: 'buttons' }]);
	});

	it('notes when the theme’s brand colour differs from the one given', () => {
		const draft: Draft = structuredClone(fresh);
		draft.chosen.colors!.recipe.anchor = '#33AA77';
		expect(colourSheet(draft)!.anchor).toEqual({ given: '#33AA77', used: sheet.brand[0].light.hex });
	});
});

describe('legibleOn', () => {
	it('keeps the palette’s ink where it reads, and falls back to black or white where it does not', () => {
		expect(legibleOn('#1F6F54', '#F3FDF8')).toBe('#F3FDF8');
		// White on a light error red (the fresh fixture's dark mode) is 2.86 to 1: the label goes black.
		expect(legibleOn('#FF6668', '#ffffff')).toBe('#000000');
		expect(legibleOn('#111111', '#222222')).toBe('#ffffff');
	});

	it('gives every brand colour card a label that reads', () => {
		const sheet = colourSheet(fresh)!;
		for (const colour of sheet.brand)
			for (const mode of ['light', 'dark'] as const) expect(contrastOf(colour.ink[mode], colour[mode].css)).toBeGreaterThanOrEqual(4.5);
	});
});

describe('cssOf with a hostile name', () => {
	it('cannot end its comment early', () => {
		const css = cssOf('Evil */ body { display: none } /*', fresh.chosen.colors!);
		expect(css.split('\n')[0]).toMatch(/^\/\* Evil \* \/ body .* \*\/$/);
		expect(css.match(/\*\//g)).toHaveLength(1);
	});
});

describe('a dark-first brand', () => {
	it('names its colours as they are in dark', () => {
		const palette = { ...fresh.chosen.colors!, ownMode: 'dark' as const };
		const sheet = colourSheet({ ...fresh, chosen: { ...fresh.chosen, colors: palette } })!;
		expect(sheet.brand.find((colour) => colour.token === 'background')!.family).toBe('black');
		expect(colourSheet(fresh)!.brand.find((colour) => colour.token === 'background')!.family).not.toBe('black');
	});
});

describe('the contrast pairs', () => {
	it('show every pair the palette checks, without a fixed list', () => {
		const palette = { ...fresh.chosen.colors!, checks: [...fresh.chosen.colors!.checks, { mode: 'light' as const, text: 'foreground' as const, on: 'muted' as const, ratio: 1, pass: true }] };
		const sheet = colourSheet({ ...fresh, chosen: { ...fresh.chosen, colors: palette } })!;
		const added = sheet.pairs.light.find((pair) => pair.text === 'foreground' && pair.on === 'muted')!;
		expect(added.use).toBe('Text on a quiet fill');
		// Measured here, not copied from the check.
		expect(added.ratio).toBeGreaterThan(4.5);
		expect(sheet.pairs.dark.some((pair) => pair.text === 'foreground' && pair.on === 'muted')).toBe(false);
		const keys = sheet.pairs.light.map((pair) => `${pair.text} ${pair.on}`);
		expect(new Set(keys).size).toBe(keys.length);
	});
});

describe('text on the error colour', () => {
	it('is white in light and the page colour in dark, as the button sets it', () => {
		const sheet = colourSheet(fresh)!;
		const palette = fresh.chosen.colors!;
		expect(sheet.pairs.light.find((pair) => pair.on === 'destructive')!.textCss).toBe('#ffffff');
		const dark = sheet.pairs.dark.find((pair) => pair.on === 'destructive')!;
		expect(dark.textCss).toBe(palette.dark.background);
		// Halde's light dark-mode red carried white at 2.86 to 1; the page colour reads.
		expect(dark.ratio).toBeGreaterThanOrEqual(4.5);
	});
});
