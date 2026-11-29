/** What the logo adopter settles so a logo shows: the ground it is made for, and `currentColor`. */
import { describe, expect, it } from 'vitest';
import { languageOf } from '../words/language.ts';
import { groundOf, markGround, resolveCurrentColor } from './logo.ts';

describe('a logo made for a ground', () => {
	it('reads light artwork as made for a dark ground, and dark or unpainted shapes as made for a light one', () => {
		expect(groundOf('<svg><path fill="#F7F8F8" d="M0 0h1v1z"/></svg>')).toBe('dark');
		expect(groundOf('<svg><path fill="#252525" d="M0 0h1v1z"/></svg>')).toBe('light');
		expect(groundOf('<svg><path d="M0 0h1v1z"/></svg>')).toBe('light');
		expect(groundOf('<svg><style>.a{fill:#FFFFFF}</style><path class="a" fill="#FFFFFF" d="M0 0h1v1z"/><text fill="#E6EDF3">x</text></svg>')).toBe('dark');
	});

	it('writes the ground on the root once', () => {
		const once = markGround('<svg viewBox="0 0 1 1"><g/></svg>', 'dark');
		expect(once).toBe('<svg data-ground="dark" viewBox="0 0 1 1"><g/></svg>');
		expect(markGround(once, 'light')).toBe('<svg data-ground="light" viewBox="0 0 1 1"><g/></svg>');
	});

	it('gives a currentColor logo the colour the site shows it in (Linear: white on its dark page)', () => {
		const svg = '<svg fill="currentColor" color="currentColor"><path d="M0 0h1v1z"/></svg>';
		const onDark = resolveCurrentColor(svg, true, { onLight: '#08090A', onDark: '#f7f8f8' });
		expect(onDark.color).toBe('#F7F8F8');
		expect(onDark.svg).not.toMatch(/currentcolor/i);
		expect(groundOf(onDark.svg)).toBe('dark');
		expect(resolveCurrentColor(svg, false, { onLight: '#08090A' }).color).toBe('#08090A');
		expect(resolveCurrentColor('<svg><path fill="#000"/></svg>', false, {}).color).toBeUndefined();
	});
});

describe('the language of the material', () => {
	it('tells German from English by its small words, and leaves short or mixed text English', () => {
		expect(languageOf('Wir planen und bauen Heizungen, Wärmepumpen und Bäder in Stuttgart und Umgebung. Seit 1958 im Familienbesitz, mit 42 Mitarbeitern. Ein Ansprechpartner für alles, auf den man sich verlassen kann, und die Monteure sind immer dieselben.')).toBe('de');
		expect(languageOf('We bake four loaves, each fermented for three days, with flour from the mill. We sell from seven until the bread is gone and we are not a chain.')).toBe('en');
		expect(languageOf('Ritter Sport Schokolade')).toBe('en');
	});
});
