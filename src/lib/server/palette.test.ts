/**
 * Guards `derivePalette` against change. It was checked over about 25,000 palettes before anything
 * else was added to `palette.ts`; the first test runs a spread of recipes (every hue, light to dark,
 * grey to vivid, with each harmony and grey temperature) and compares a digest of the complete
 * results with the digest the untouched code gave. If it fails, a change to the file moved the
 * colours of brands that were made before it. The rest tries `seenPalette`, the palette of colours
 * a brand already uses.
 */
import { createHash } from 'node:crypto';
import { clampChroma, formatHex, parse, wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';
import type { ColorRecipe } from '#lib/brand.ts';
import { derivePalette, seenPalette, type SeenColors } from './palette.ts';

const HARMONIES: ColorRecipe['harmony'][] = ['monochrome', 'analogous', 'complementary', 'triadic'];
const NEUTRALS: ColorRecipe['neutral'][] = ['warm', 'neutral', 'cool'];

/** Anchors across the whole colour space, as hex values a caller could send. */
function anchors(): string[] {
	const list = new Set(['#000000', '#171717', '#777777', '#CCCCCC', '#F5F5F5', '#FFFFFF', '#2F6FED', '#B4472B', '#FACC15']);
	for (let h = 0; h < 360; h += 15)
		for (const l of [0.3, 0.45, 0.6, 0.75, 0.9])
			for (const c of [0.03, 0.1, 0.2]) list.add(formatHex(clampChroma({ mode: 'oklch', l, c, h }, 'oklch')).toUpperCase());
	return [...list];
}

function digest(): { count: number; hash: string } {
	const hash = createHash('sha256');
	let count = 0;
	for (const anchor of anchors())
		for (const harmony of HARMONIES)
			for (const neutral of NEUTRALS) {
				hash.update(JSON.stringify(derivePalette({ anchor, harmony, neutral, distance: 'between' })));
				count++;
			}
	return { count, hash: hash.digest('hex') };
}

describe('derivePalette', () => {
	it('gives exactly what it gave since focus rings, field edges and the error red were made usable', () => {
		const { count, hash } = digest();
		expect(count).toBe(3960);
		expect(hash).toBe('70a45962af52d51915815ba153f861a755afb4e940cd3753aea67e345fbad929');
	}, 120_000);

	it('makes focus rings and field edges visible and the error red usable, for every recipe', () => {
		const failures: string[] = [];
		const ratio = (a: string, b: string) => wcagContrast(formatHex(parse(a))!, formatHex(parse(b))!);
		for (const anchor of anchors())
			for (const harmony of HARMONIES)
				for (const neutral of NEUTRALS) {
					const palette = derivePalette({ anchor, harmony, neutral, distance: 'between' });
					for (const mode of ['light', 'dark'] as const) {
						const t = palette[mode];
						for (const on of [t.background, t.card, t.muted]) if (ratio(t.ring, on) < 3) failures.push(`${anchor} ${mode} ring ${ratio(t.ring, on)}`);
						for (const on of [t.background, t.card]) if (ratio(t.input, on) < 3) failures.push(`${anchor} ${mode} input ${ratio(t.input, on)}`);
						const onRed = mode === 'light' ? '#FFFFFF' : t.background;
						if (ratio(onRed, t.destructive) < 4.5) failures.push(`${anchor} ${mode} text on red ${ratio(onRed, t.destructive)}`);
					}
					if (!palette.checks.every((check) => check.pass)) failures.push(`${anchor} ${harmony} ${neutral}: ${palette.checks.filter((c) => !c.pass).map((c) => `${c.mode} ${c.text}/${c.on}`).join(', ')}`);
				}
		expect(failures.slice(0, 5)).toEqual([]);
	}, 120_000);

	it('keeps a sample palette as it was', () => {
		const palette = derivePalette({ anchor: '#2F6FED', harmony: 'analogous', neutral: 'cool', distance: 'close' });
		expect(palette.light.primary).toBe('oklch(0.564 0.202 261.996)');
		expect(palette.checks.every((check) => check.pass)).toBe(true);
	});
});

const shown = (token: string) => formatHex(parse(token))!.toUpperCase();

/** A small seeded random source, so a failing case can be found again. */
function random(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296;
		return seed / 4294967296;
	};
}

const at = (l: number, c: number, h: number) => formatHex(clampChroma({ mode: 'oklch', l, c, h }, 'oklch')).toUpperCase();

describe('seenPalette', () => {
	const bakery: SeenColors = {
		onPrimary: '#FFFFFF',
		background: '#F6EFE4',
		foreground: '#2B211B',
		card: '#FFFFFF',
		soft: '#E7DAC5',
		darkBackground: '#2B211B',
		darkForeground: '#F6EFE4',
		accents: ['#5E6B3A', '#C9892B']
	};
	const recipe: ColorRecipe = { anchor: '#B4472B', harmony: 'analogous', neutral: 'warm', distance: 'between' };

	it("writes the brand's colours so they show exactly as measured", () => {
		const palette = seenPalette(recipe, bakery);
		expect(shown(palette.light.primary)).toBe('#B4472B');
		expect(shown(palette.light.background)).toBe('#F6EFE4');
		expect(shown(palette.light.secondary)).toBe('#E7DAC5');
		expect(shown(palette.dark.background)).toBe('#2B211B');
		expect(palette.recipe).toBe(recipe);
		// A colour at a corner of the gamut, where three decimals would move a channel.
		expect(shown(seenPalette({ ...recipe, anchor: '#F2B705' }, {}).light.primary)).toBe('#F2B705');
	});

	it('completes every part a brand does not show, readable', () => {
		const palette = seenPalette(recipe, {});
		expect(palette.checks.every((check) => check.pass)).toBe(true);
		expect(shown(palette.light.primary)).toBe('#B4472B');
	});

	it("leaves a pair the brand shows alone, and repairs it on request", () => {
		const grey: SeenColors = { background: '#FFFFFF', foreground: '#A0A0A0' };
		const kept = seenPalette({ ...recipe, anchor: '#2F6FED' }, grey);
		expect(shown(kept.light.foreground)).toBe('#A0A0A0');
		expect(kept.checks.find((check) => check.mode === 'light' && check.text === 'foreground')?.pass).toBe(false);
		const repaired = seenPalette({ ...recipe, anchor: '#2F6FED' }, grey, { repair: true });
		expect(repaired.checks.every((check) => check.pass)).toBe(true);
		expect(repaired.adjusted.some((line) => line.includes('the text in light mode'))).toBe(true);
	});

	it('repairs any brand until every pair reads', () => {
		const next = random(7);
		const harmonies: ColorRecipe['harmony'][] = ['monochrome', 'analogous', 'complementary', 'triadic'];
		const failures: string[] = [];
		for (let i = 0; i < 1500; i++) {
			const hue = next() * 360;
			const anchor = at(0.25 + next() * 0.7, next() * 0.25, hue);
			const seen: SeenColors = {
				onPrimary: next() < 0.5 ? '#FFFFFF' : '#000000',
				background: at(0.86 + next() * 0.14, next() * 0.03, next() * 360),
				foreground: at(next() * 0.7, next() * 0.04, next() * 360),
				card: next() < 0.5 ? '#FFFFFF' : undefined,
				soft: next() < 0.5 ? at(0.8 + next() * 0.1, next() * 0.04, next() * 360) : undefined,
				darkBackground: next() < 0.6 ? at(0.05 + next() * 0.25, next() * 0.04, next() * 360) : undefined,
				darkForeground: next() < 0.6 ? at(0.8 + next() * 0.2, next() * 0.03, next() * 360) : undefined,
				accents: [at(0.3 + next() * 0.6, 0.05 + next() * 0.2, next() * 360), at(0.3 + next() * 0.6, 0.05 + next() * 0.2, next() * 360)].slice(0, Math.floor(next() * 3))
			};
			const brand = { anchor, harmony: harmonies[i % 4], neutral: 'warm' as const, distance: 'between' as const };
			const repaired = seenPalette(brand, seen, { repair: true });
			for (const check of repaired.checks.filter((check) => !check.pass)) failures.push(`${JSON.stringify({ brand, seen })}: ${check.mode} ${check.text} ${check.ratio}`);
			// Without repair, only the pairs made of the brand's own colours may fail.
			const faithful = seenPalette(brand, seen);
			for (const check of faithful.checks.filter((check) => !check.pass))
				if (!['foreground', 'card-foreground', 'popover-foreground', 'secondary-foreground', 'primary-foreground'].includes(check.text))
					failures.push(`faithful ${JSON.stringify({ brand, seen })}: ${check.mode} ${check.text} ${check.ratio}`);
			if (shown(faithful.light.primary) !== anchor) failures.push(`moved ${anchor}`);
		}
		expect(failures.slice(0, 5)).toEqual([]);
	}, 120_000);

	it('says what is wrong with a colour that is not hex', () => {
		expect(() => seenPalette(recipe, { background: 'cream' })).toThrow(/background colour "cream" is not a hex colour/);
		expect(() => seenPalette({ ...recipe, anchor: 'rust' }, {})).toThrow(/not a hex colour/);
	});
});
