import { describe, expect, it } from 'vitest';
import { MOTIONS } from '#lib/presets.ts';
import { durationMs, overshootOf, pointsOf, progressAt, snippetsOf, springOf } from './motion.ts';

describe('pointsOf', () => {
	it('reads cubic-bezier and the keywords', () => {
		expect(pointsOf('cubic-bezier(0.2, 0, 0, 1)')).toEqual([0.2, 0, 0, 1]);
		expect(pointsOf(' cubic-bezier(.34,1.56,.64,1) ')).toEqual([0.34, 1.56, 0.64, 1]);
		expect(pointsOf('ease-out')).toEqual([0, 0, 0.58, 1]);
		expect(pointsOf('linear')).toEqual([0, 0, 1, 1]);
	});
	it('refuses what is not a cubic curve', () => {
		expect(pointsOf('steps(4, end)')).toBeUndefined();
		expect(pointsOf('linear(0, 0.5 30%, 1)')).toBeUndefined();
		expect(pointsOf('cubic-bezier(1.2, 0, 0, 1)')).toBeUndefined();
		expect(pointsOf('cubic-bezier(0.2, 0, 0)')).toBeUndefined();
	});
});

describe('durationMs', () => {
	it('reads ms, s and bare numbers', () => {
		expect(durationMs('150ms')).toBe(150);
		expect(durationMs('0.3s')).toBe(300);
		expect(durationMs('220')).toBe(220);
		expect(durationMs('fast')).toBeUndefined();
	});
});

describe('the curve', () => {
	it('runs from 0 to 1 and agrees with linear', () => {
		expect(progressAt([0, 0, 1, 1], 0.37)).toBeCloseTo(0.37, 4);
		expect(progressAt([0.2, 0, 0, 1], 0)).toBe(0);
		expect(progressAt([0.2, 0, 0, 1], 1)).toBe(1);
	});
	it('finds the overshoot of the expressive preset and none in the others', () => {
		const [calm, brisk, expressive] = MOTIONS.map((motion) => pointsOf(motion.easing)!);
		expect(overshootOf(calm).over).toBe(0);
		expect(overshootOf(brisk).over).toBe(0);
		expect(overshootOf(expressive).over).toBeGreaterThan(0.05);
	});
});

describe('springOf', () => {
	it('gives a critically damped spring for a curve that never passes its end', () => {
		const spring = springOf([0.2, 0, 0, 1], 150);
		expect(spring.dampingRatio).toBe(1);
		expect(spring.bounce).toBe(0);
		// Settles in about 150 ms: 5.83 / ω = 0.15 s.
		expect(5.83 / Math.sqrt(spring.stiffness)).toBeCloseTo(0.15, 2);
	});
	it('swings for a curve that overshoots, and a longer duration is a softer spring', () => {
		const quick = springOf([0.34, 1.56, 0.64, 1], 200);
		const slow = springOf([0.34, 1.56, 0.64, 1], 400);
		expect(quick.dampingRatio).toBeLessThan(1);
		expect(quick.bounce).toBeGreaterThan(0);
		expect(slow.stiffness).toBeLessThan(quick.stiffness);
		expect(slow.dampingRatio).toBe(quick.dampingRatio);
	});
});

describe('snippetsOf', () => {
	it('writes every tool for a curve', () => {
		const snippets = snippetsOf(MOTIONS[1]);
		expect(snippets.map((s) => s.id)).toEqual(['css', 'tailwind', 'js', 'bezier', 'framer', 'swift', 'compose']);
		expect(snippets.find((s) => s.id === 'tailwind')!.code).toContain('ease-[cubic-bezier(0.2,0,0,1)]');
		expect(snippets.find((s) => s.id === 'compose')!.code).toContain('CubicBezierEasing(0.2f, 0f, 0f, 1f)');
		expect(snippets.find((s) => s.id === 'swift')!.code).toContain('.timingCurve(0.2, 0, 0, 1, duration: 0.15)');
	});
	it('keeps an easing that is no curve as it is, and only where it can be carried', () => {
		const snippets = snippetsOf({ id: 'captured', title: 'Captured', note: '', duration: '0.25s', easing: 'steps(3, end)' });
		expect(snippets.map((s) => s.id)).toEqual(['css', 'tailwind', 'js']);
		expect(snippets[2].code).toContain("duration: 250, easing: 'steps(3, end)'");
	});
});
