/**
 * Three faults found by taking real brands to sign-off: a dark-first brand's own button colours
 * changed in its own mode, a logo filled with `rgb()` read as made for a light ground, and
 * measured values put on the table beside presets only.
 */
import { formatHex, parse } from 'culori';
import { describe, expect, it } from 'vitest';
import type { Origin } from '#lib/brand.ts';
import { seenPalette } from '../palette.ts';
import { groundOf } from './adopters/logo.ts';
import { decides } from './index.ts';

const shown = (token: string) => formatHex(parse(token))!.toUpperCase();
const linear = { anchor: '#5E6AD2', harmony: 'complementary' as const, neutral: 'cool' as const, distance: 'between' as const };
const linearSeen = { onPrimary: '#FFFFFF', darkBackground: '#08090A', darkForeground: '#F7F8F8', accents: ['#E4F222'] };

describe('a brand that is dark throughout', () => {
	it('keeps its own brand colour and white button text in its own (dark) mode', () => {
		const palette = seenPalette(linear, { ...linearSeen, darkFirst: true });
		expect(shown(palette.dark.primary)).toBe('#5E6AD2');
		expect(shown(palette.dark['primary-foreground'])).toBe('#FFFFFF');
		expect(palette.checks.find((check) => check.mode === 'dark' && check.text === 'primary-foreground')?.pass).toBe(true);
		// Without the mark the dark sheet is completed as before: lighter, with dark text.
		expect(shown(seenPalette(linear, linearSeen).dark.primary)).not.toBe('#5E6AD2');
	});

	it('takes the accent role from the brand colour when the further colour is only seen in small amounts', () => {
		const quiet = seenPalette(linear, { ...linearSeen, darkFirst: true, accentFromBrand: true });
		const hue = (token: string) => (parse(token) as { h?: number }).h ?? 0;
		expect(Math.abs(hue(quiet.dark.accent) - hue(quiet.dark.primary))).toBeLessThan(5);
		expect(shown(quiet.light['chart-2'])).toBe('#E4F222');
	});
});

describe('the ground of a logo', () => {
	it('reads a fill written as rgb() whole', () => {
		expect(groundOf('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="rgb(247, 248, 248)" d="M0 0h10v10H0z"/></svg>')).toBe('dark');
		expect(groundOf('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path style="fill: rgb(247, 248, 248)" d="M0 0h10v10H0z"/></svg>')).toBe('dark');
	});

	it('measures the rendered logo when no colour can be read from its markup', () => {
		const css = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>.a{fill:var(--x, #F7F8F8)}</style><path class="a" fill="var(--x)" style="fill:#F7F8F8" d="M0 0h10v10H0z"/></svg>';
		expect(groundOf(css)).toBe('dark');
	});
});

describe('what goes on the table', () => {
	const origin: Origin = { from: 'captured', sources: [], confidence: 0.5 };
	const option = (extra: object = {}) => ({ title: 'B', reason: '', value: {} as never, ...extra });

	it('decides a measured value whose only alternatives are presets', () => {
		expect(decides({ alternatives: [option(), option()] })).toBe(true);
	});

	it('puts it on the table beside another reading of the material or a needed repair', () => {
		expect(decides({ alternatives: [option({ origin }), option()] })).toBe(false);
		expect(decides({ alternatives: [option({ real: true })] })).toBe(false);
	});
});
