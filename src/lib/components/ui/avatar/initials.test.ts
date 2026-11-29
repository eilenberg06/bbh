import { describe, expect, it } from 'vitest';
import { initialsOf } from './initials.ts';

describe('initialsOf', () => {
	it('takes the first and the last word', () => {
		expect(initialsOf('Mira Okafor')).toBe('MO');
		expect(initialsOf('Jonas van der Berg')).toBe('JB');
	});
	it('skips words without letters', () => {
		expect(initialsOf('Lumen & Rye')).toBe('LR');
	});
	it('takes one letter of one word, upper case', () => {
		expect(initialsOf('halde')).toBe('H');
	});
	it('keeps letters outside ASCII', () => {
		expect(initialsOf('Øystein Ærø')).toBe('ØÆ');
		expect(initialsOf('élodie')).toBe('É');
	});
	it('says "?" for nothing', () => {
		expect(initialsOf('')).toBe('?');
		expect(initialsOf('  & ')).toBe('?');
	});
});
