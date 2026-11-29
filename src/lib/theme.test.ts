import { describe, expect, it } from 'vitest';
import type { FontFace, FontSystem } from './brand.ts';
import { FONT_SYSTEMS } from './presets.ts';
import { DEFAULT_LOOK, fontFaceCss, fontsHref, sharedVars, type Look } from './theme.ts';

/** The address `fontsHref` gave before faces could load from files, kept here to compare. */
function before(looks: Look[]): string {
	const weights = new Map<string, Set<number>>();
	for (const look of looks)
		for (const face of [look.fonts.heading, look.fonts.body, look.fonts.mono]) {
			const set = weights.get(face.family) ?? new Set<number>();
			for (const weight of face.weights) set.add(weight);
			weights.set(face.family, set);
		}
	const families = [...weights].map(([family, set]) => `family=${family.replaceAll(' ', '+')}:wght@${[...set].sort((a, b) => a - b).join(';')}`);
	return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}

const look = (fonts: FontSystem): Look => ({ ...DEFAULT_LOOK, fonts });

const own: FontFace = {
	family: 'Lumen Display',
	weights: [600],
	fallback: 'ui-serif, Georgia, serif',
	source: 'files',
	files: [{ url: '/sources/website-1/fonts/a.woff2', weight: '600', style: 'normal', format: 'woff2' }]
};
const installed: FontFace = { family: 'Helvetica Neue', weights: [400, 700], fallback: 'ui-sans-serif, sans-serif', source: 'system' };
const captured = (heading: FontFace, body: FontFace): FontSystem => ({ ...FONT_SYSTEMS[6], id: 'captured', heading, body });

describe('fontsHref', () => {
	it('gives the same address as before for every preset, alone and together', () => {
		for (const preset of FONT_SYSTEMS) expect(fontsHref([look(preset)])).toBe(before([look(preset)]));
		const all = FONT_SYSTEMS.map(look);
		expect(fontsHref(all)).toBe(before(all));
	});

	it('leaves out faces that load from files or from the system', () => {
		const href = fontsHref([look(captured(own, installed))]);
		expect(href).not.toMatch(/Lumen|Helvetica/);
		expect(href).toContain('family=JetBrains+Mono');
	});

	it('is empty when no face is on Google Fonts', () => {
		expect(fontsHref([look({ ...captured(own, installed), mono: { ...installed, family: 'Menlo' } })])).toBe('');
	});
});

describe('fontFaceCss', () => {
	it('is empty for the presets', () => {
		expect(fontFaceCss(FONT_SYSTEMS.map(look))).toBe('');
	});

	it('writes one rule per file, through the given address, once per page', () => {
		const looks = [look(captured(own, installed)), look(captured(own, own))];
		const css = fontFaceCss(looks, (url) => `/b/lumen${url}`);
		expect(css).toBe(
			'@font-face{font-family:"Lumen Display";src:url("/b/lumen/sources/website-1/fonts/a.woff2") format("woff2");font-weight:600;font-style:normal;font-display:swap}'
		);
	});

	it('keeps ranges, italics and absolute addresses', () => {
		const face: FontFace = {
			...own,
			files: [
				{ url: '/sources/s/v.woff2', weight: '100 900', style: 'italic', format: 'woff2' },
				{ url: 'https://cdn.example.com/f.ttf', weight: 'bold', style: 'normal', format: 'ttf' }
			]
		};
		const css = fontFaceCss([look(captured(face, face))], (url) => `https://brand.example${url}`);
		expect(css).toContain('src:url("https://brand.example/sources/s/v.woff2") format("woff2");font-weight:100 900;font-style:italic');
		expect(css).toContain('src:url("https://cdn.example.com/f.ttf") format("truetype");font-weight:bold');
	});

	it('writes nothing that came from outside unchecked', () => {
		const evil: FontFace = {
			family: 'Evil"} body{color:red} x{"',
			weights: [400],
			fallback: 'sans-serif',
			source: 'files',
			files: [
				{ url: '/sources/s/a.woff2"); } body { background: url("x', weight: '400', style: 'normal' },
				{ url: 'javascript:alert(1)', weight: '400', style: 'normal' },
				{ url: '//evil.example/a.woff2', weight: '400', style: 'normal' },
				{ url: '/sources/s/b.woff2', weight: '400; color: red', style: 'normal' },
				{ url: '/sources/s/c.woff2', weight: '400', style: 'normal</style><script>', format: 'woff2</style>' }
			]
		};
		const css = fontFaceCss([look(captured(evil, evil))]);
		expect(css).toBe('@font-face{font-family:"Evil bodycolorred x";src:url("/sources/s/c.woff2");font-weight:400;font-style:normal;font-display:swap}');
		expect(sharedVars(look(captured(evil, evil)))['--font-heading']).toBe('"Evil bodycolorred x", sans-serif');
	});
});

describe('the button radius', () => {
	it('is a variable of its own only when the brand has pill buttons', () => {
		expect(sharedVars(DEFAULT_LOOK)['--radius-button']).toBeUndefined();
		const pills: Look = { ...DEFAULT_LOOK, roundness: { ...DEFAULT_LOOK.roundness, buttonRadius: '9999px' } };
		expect(sharedVars(pills)['--radius-button']).toBe('9999px');
		expect(sharedVars(pills)['--radius']).toBe(DEFAULT_LOOK.roundness.radius);
	});
});

describe('the entrance', () => {
	it('is a speed and curve of its own only for a brand that has them', () => {
		const plain = sharedVars(DEFAULT_LOOK);
		expect(plain['--duration-entrance']).toBeUndefined();
		expect(plain['--easing-entrance']).toBeUndefined();
		const lively: Look = { ...DEFAULT_LOOK, motion: { ...DEFAULT_LOOK.motion, entrance: { duration: '600ms', easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' } } };
		expect(sharedVars(lively)).toMatchObject({ '--duration-entrance': '600ms', '--easing-entrance': 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
		expect(sharedVars(lively)['--duration']).toBe(DEFAULT_LOOK.motion.duration);
	});
});
