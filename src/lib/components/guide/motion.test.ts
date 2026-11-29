// The guide's screen changes: the brand's time and curve read from CSS, and the curve as CSS draws it.
import { describe, expect, it } from 'vitest';
import { bezier, msOf, pointsOf } from './motion.ts';

describe('the brand’s timing', () => {
	it('reads CSS times', () => {
		expect(msOf('220ms')).toBe(220);
		expect(msOf(' 0.3s ')).toBe(300);
		expect(msOf('fast')).toBeUndefined();
		expect(msOf(undefined)).toBeUndefined();
	});

	it('reads curves, named or written out, and falls back to ease', () => {
		expect(pointsOf('cubic-bezier(0.2, 0.7, 0.2, 1)')).toEqual([0.2, 0.7, 0.2, 1]);
		expect(pointsOf('ease-out')).toEqual([0, 0, 0.58, 1]);
		expect(pointsOf('steps(4)')).toEqual([0.25, 0.1, 0.25, 1]);
	});

	it('eases as CSS does', () => {
		const linear = bezier([0, 0, 1, 1]);
		expect(linear(0.3)).toBeCloseTo(0.3, 3);
		const out = bezier([0.2, 0.7, 0.2, 1]);
		expect(out(0)).toBe(0);
		expect(out(1)).toBe(1);
		expect(out(0.5)).toBeGreaterThan(0.8);
		// Monotonic for an ordinary curve.
		let last = 0;
		for (let t = 0.05; t <= 1; t += 0.05) {
			expect(out(t)).toBeGreaterThanOrEqual(last);
			last = out(t);
		}
	});
});
