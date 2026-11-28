// Tests for the words the kit's blocks are set in: what is taken from the brand, and the figures
// the statistics block finds in it (never one the brand did not state).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import { copyOf } from '#lib/components/brand/kit.ts';
import { blockContent, clip, figureTexts, figuresIn } from './content.ts';

const halde = JSON.parse(readFileSync(new URL('../../../../../fixtures/fresh/draft.json', import.meta.url), 'utf8')) as Draft;

describe('blockContent', () => {
	it('takes the values, the strategy and the logo from the brand', () => {
		const content = blockContent(halde.name, copyOf(halde), halde, { light: 'data:light', dark: 'data:dark' });
		expect(content.headline).toBe('Your cellar is full enough.');
		expect(content.action).toBe('Borrow properly');
		expect(content.eyebrow).toBe('Serviced · Sturdy · Unfussy');
		expect(content.values).toHaveLength(6);
		expect(content.purpose.length).toBeLessThanOrEqual(161);
		expect(content.logo).toEqual({ light: 'data:light', dark: 'data:dark' });
	});

	it('works with the name and the copy alone', () => {
		const content = blockContent('Lumen & Rye', { headline: 'Slow bread', body: 'Baked before sunrise.', button: 'Order' });
		expect(content.values).toEqual([]);
		expect(content.eyebrow).toBe('');
		expect(content.purpose).toBe('');
		expect(content.logo).toBeNull();
	});

	it('keeps no dark logo that is the same as the light one, and no logo without a light one', () => {
		expect(blockContent('A', copyOf(halde), halde, { light: 'x', dark: 'x' }).logo).toEqual({ light: 'x' });
		expect(blockContent('A', copyOf(halde), halde, { light: null, dark: 'x' }).logo).toBeNull();
	});
});

describe('clip', () => {
	it('cuts at a word and marks the cut', () => {
		expect(clip('short', 10)).toBe('short');
		expect(clip('one two three four five', 12)).toBe('one two…');
	});
});

describe('figuresIn', () => {
	it('finds the numbers the Halde brand states, with what they count', () => {
		const figures = figuresIn(figureTexts(blockContent(halde.name, copyOf(halde), halde)));
		expect(figures.map((f) => `${f.figure} ${f.unit}`.trim())).toEqual(['13 minutes', '3 steps', '4 times']);
		expect(figures[0].label).toBe('Most drills run for thirteen minutes in their whole life.');
	});

	it('reads digits, percentages and number words, one per sentence', () => {
		const figures = figuresIn(['We bake 400 loaves a day. 98% of our flour is local, and 12 farms grow it.', 'Open since 1998.']);
		expect(figures).toEqual([
			{ figure: '400', unit: 'loaves', label: 'We bake 400 loaves a day.' },
			{ figure: '98%', unit: '', label: '98% of our flour is local, and 12 farms grow it.' },
			{ figure: '1998', unit: '', label: 'Open since 1998.' }
		]);
	});

	it('does not take "one" or numbers inside words, and finds nothing where there is nothing', () => {
		expect(figuresIn(['The one tool you need.', 'Version b2b and x86 builds.'])).toEqual([]);
		expect(figuresIn([''])).toEqual([]);
	});

	it('counts the same figure once, as when the headline is the paragraph clipped', () => {
		const body = 'A bakery in Berlin. Four loaves, three days each, flour from one mill.';
		expect(figuresIn([body, 'Four loaves,…']).map((f) => f.label)).toEqual(['Four loaves, three days each, flour from one mill.']);
	});

	it('stops at the maximum and skips repeated sentences', () => {
		const texts = ['Two steps.', 'Two steps.', 'Three days.', 'Four weeks.', 'Five years.'];
		expect(figuresIn(texts, 3).map((f) => f.figure)).toEqual(['2', '3', '4']);
	});
});
