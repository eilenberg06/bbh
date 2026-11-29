// Checks that the studio's frame picks a logo file that reads on its page, and a tile or nothing where none does.
import { describe, expect, it } from 'vitest';
import { lookOf } from '#lib/theme.ts';
import { frameLogo, pickFrameLogos } from './frame-logo.ts';

const OFF_WHITE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1340 520" width="77" height="30" data-ground="dark"><g transform="scale(8.829)"><rect x="22" width="18" height="18" fill="#F6F3ED"/><path d="M19 8H2v31h31V21" fill="none" stroke="#F6F3ED" stroke-width="4"/></g><path d="M560 120h420v60H800v300h-60V180H560z M1040 200h60v280h-60z" fill="#F6F3ED"/></svg>`;
/** Toji as an older capture stored it: the corner in the dark ink, the square and the name in off-white. */
const MIXED = OFF_WHITE.replace('stroke="#F6F3ED"', 'stroke="#1F201A"');
const grounds = { light: '#ffffff', dark: '#0a0a0a', brand: '#171717' };
const colors = lookOf(null).colors;

describe('frameLogo', () => {
	it('shows an off-white logo as itself on dark and as its version for a light ground on light', () => {
		const picks = frameLogo(1, OFF_WHITE, '/brand/export/logo.svg?v=abc', colors, grounds, true);
		expect(picks.dark?.address).toMatch(/^\/brand\/export\/logo(-on-dark)?\.svg\?/);
		expect(picks.dark?.tile).toBeUndefined();
		expect(picks.light?.address).toMatch(/^\/brand\/export\/logo-(on-light|mono-black)\.svg\?logo=1&v=abc$/);
		expect(picks.light?.tile).toBeUndefined();
	});

	it('does not take a logo half lost on the light page for reading there', () => {
		const picks = frameLogo(1, MIXED, '/brand/export/logo.svg?v=abc', colors, grounds, true);
		expect(picks.light?.address).not.toBe('/brand/export/logo.svg?v=abc');
	});

	it('sets a lone logo that is lost on a ground on a tile of the other page colour, or nothing', () => {
		const lone = pickFrameLogos({ 'logo.svg': OFF_WHITE }, grounds, true);
		expect(lone.dark).toEqual({ file: 'logo.svg' });
		expect(lone.light).toEqual({ file: 'logo.svg', tile: '#0a0a0a' });
		const grey = OFF_WHITE.replaceAll('#F6F3ED', '#7a7a7a');
		expect(pickFrameLogos({ 'logo.svg': grey }, { light: '#7a7a7a', dark: '#7b7b7b', brand: '#7a7a7a' }, true)).toEqual({ light: null, dark: null });
	});
});
