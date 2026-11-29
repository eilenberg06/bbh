// The public form of a chosen option's reason: no comparison with options that are gone, no "you".
import { describe, expect, it } from 'vitest';
import { publicReason } from './exports.ts';

describe('publicReason', () => {
	it('drops the sentences that compare with an option letter or speak to the person', () => {
		const reason =
			'Moss green carries the wool and the hills. It is more self-assured than option A. Your customers already know it from the farm. B and C were louder. It holds at small sizes.';
		expect(publicReason(reason)).toBe('Moss green carries the wool and the hills. It holds at small sizes.');
	});

	it('keeps a reason with none of that as it is, and gives nothing for nothing', () => {
		expect(publicReason('A calm serif for long reading.')).toBe('A calm serif for long reading.');
		expect(publicReason('Quieter than A.')).toBe('');
		expect(publicReason(undefined)).toBe('');
	});
});
