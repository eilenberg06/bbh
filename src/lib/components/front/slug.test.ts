// What a typed brand address (slug) may look like, before the registry says whether it is free.
import { describe, expect, it } from 'vitest';
import { slugFormProblem, tidySlug } from './slug.ts';

describe('a typed slug', () => {
	it('is trimmed and lower-cased', () => {
		expect(tidySlug('  Lumen-Rye ')).toBe('lumen-rye');
	});

	it('passes when it is 2 to 40 letters, digits and single dashes', () => {
		for (const slug of ['ab', 'lumen-rye', 'brand-2', 'a'.repeat(40)]) expect(slugFormProblem(slug), slug).toBeUndefined();
	});

	it('says what is wrong otherwise, in words a person can act on', () => {
		expect(slugFormProblem('')).toMatch(/address/);
		expect(slugFormProblem('a')).toMatch(/at least 2/);
		expect(slugFormProblem('a'.repeat(41))).toMatch(/at most 40/);
		expect(slugFormProblem('lumen rye')).toMatch(/“lumen-rye”/);
		expect(slugFormProblem('café')).toMatch(/letters a to z/);
		expect(slugFormProblem('-halde')).toMatch(/Start and end/);
		expect(slugFormProblem('halde-')).toMatch(/Start and end/);
		expect(slugFormProblem('lumen--rye')).toMatch(/one dash/);
	});
});
