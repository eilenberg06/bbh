import { describe, expect, it } from 'vitest';
import {
	arcPath,
	colourOf,
	dashOf,
	describeRow,
	describeSlice,
	highest,
	markerOf,
	markerPath,
	MARKERS,
	niceScale,
	patternOf,
	percent,
	slicesOf,
	spread,
	stepTo,
	valueOf
} from './chart.ts';

describe('niceScale', () => {
	it('ends on a round number at or above the highest value', () => {
		expect(niceScale(87)).toEqual({ top: 100, ticks: [0, 25, 50, 75, 100] });
		expect(niceScale(100).top).toBe(100);
		expect(niceScale(1234).top).toBe(1500);
		expect(niceScale(0.42).ticks).toEqual([0, 0.2, 0.4, 0.6]);
	});
	it('gives an axis for nothing', () => {
		expect(niceScale(0)).toEqual({ top: 1, ticks: [0, 0.5, 1] });
		expect(niceScale(Number.NaN).top).toBe(1);
	});
	it('keeps ticks free of floating-point dust', () => {
		for (const tick of niceScale(0.7).ticks) expect(String(tick).length).toBeLessThan(6);
	});
});

describe('series signs', () => {
	it('gives each of the first five series its own colour, pattern, marker and dash', () => {
		const signs = [0, 1, 2, 3, 4].map((i) => `${colourOf(i)}|${patternOf(i)}|${markerOf(i)}|${dashOf(i)}`);
		expect(new Set(signs).size).toBe(5);
		expect(new Set([0, 1, 2, 3, 4].map(patternOf)).size).toBe(5);
		expect(new Set([0, 1, 2, 3, 4].map(markerOf)).size).toBe(5);
		expect(colourOf(0)).toBe('var(--chart-1)');
		expect(colourOf(5)).toBe('var(--chart-1)');
	});
	it('draws every marker as a closed path', () => {
		for (const marker of MARKERS) expect(markerPath(marker, 10, 10, 4)).toMatch(/^M.*Z$/);
	});
});

describe('values', () => {
	it('reads numbers and draws what is missing or negative as 0', () => {
		expect(valueOf({ a: 3 }, 'a')).toBe(3);
		expect(valueOf({ a: '4' }, 'a')).toBe(4);
		expect(valueOf({ a: -2 }, 'a')).toBe(0);
		expect(valueOf({}, 'a')).toBe(0);
		expect(highest([{ a: 1, b: 9 }, { a: 5 }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }])).toBe(9);
		expect(highest([], [])).toBe(0);
	});
});

describe('donut', () => {
	it('shares the turn by value', () => {
		const slices = slicesOf([
			{ label: 'A', value: 3 },
			{ label: 'B', value: 1 }
		]);
		expect(slices.map((s) => s.share)).toEqual([0.75, 0.25]);
		expect(slices[1]).toMatchObject({ start: 0.75, end: 1 });
	});
	it('survives a whole of nothing', () => {
		expect(slicesOf([{ label: 'A', value: 0 }])[0].share).toBe(0);
	});
	it('draws a whole ring as two halves and nothing as nothing', () => {
		expect(arcPath(50, 50, 30, 40, 0, 1).match(/M/g)).toHaveLength(2);
		expect(arcPath(50, 50, 30, 40, 0.2, 0.2)).toBe('');
		expect(arcPath(50, 50, 30, 40, 0, 0.25)).toBe('M50,10A40,40 0 0,1 90,50L80,50A30,30 0 0,0 50,20Z');
	});
	it('writes small shares with a decimal', () => {
		expect(percent(0.423)).toBe('42 %');
		expect(percent(0.034)).toBe('3.4 %');
		expect(percent(0)).toBe('0 %');
	});
});

describe('words', () => {
	it('says what a category holds', () => {
		const series = [
			{ key: 'web', label: 'Website' },
			{ key: 'mail', label: 'Newsletter' }
		];
		expect(describeRow({ month: 'March', web: 1200, mail: 80 }, 'month', series)).toBe('March: Website 1,200, Newsletter 80');
		expect(describeSlice({ label: 'Website', value: 420, share: 0.42 })).toBe('Website: 420, 42 %');
	});
});

describe('stepTo', () => {
	it('steps with the arrows and stops at the ends', () => {
		expect(stepTo('ArrowRight', null, 4)).toBe(0);
		expect(stepTo('ArrowRight', 3, 4)).toBe(3);
		expect(stepTo('ArrowLeft', null, 4)).toBe(3);
		expect(stepTo('ArrowLeft', 0, 4)).toBe(0);
		expect(stepTo('End', 1, 4)).toBe(3);
		expect(stepTo('Home', 2, 4)).toBe(0);
	});
	it('lets go with Escape, and leaves other keys to the page', () => {
		expect(stepTo('Escape', 2, 4)).toBeNull();
		expect(stepTo('Escape', null, 4)).toBeUndefined();
		expect(stepTo('Tab', 1, 4)).toBeUndefined();
		expect(stepTo('ArrowRight', null, 0)).toBeUndefined();
	});
});

describe('spread', () => {
	it('leaves labels that do not touch where they are', () => {
		expect(spread([10, 50, 90], 14, 0, 100)).toEqual([10, 50, 90]);
	});
	it('pushes overlapping labels apart, in their order', () => {
		const placed = spread([50, 52, 51], 14, 0, 200);
		const sorted = [...placed].sort((a, b) => a - b);
		expect(sorted[1] - sorted[0]).toBeGreaterThanOrEqual(14);
		expect(sorted[2] - sorted[1]).toBeGreaterThanOrEqual(14);
		expect(placed[0]).toBeLessThan(placed[2]);
		expect(placed[2]).toBeLessThan(placed[1]);
	});
	it('keeps them inside the plot', () => {
		const placed = spread([95, 96, 97], 10, 0, 100);
		expect(Math.max(...placed)).toBeLessThanOrEqual(100);
		expect(Math.min(...placed)).toBeGreaterThanOrEqual(0);
	});
});
