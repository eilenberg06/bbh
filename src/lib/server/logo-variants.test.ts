import { readFileSync } from 'node:fs';
import { wcagContrast } from 'culori';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import {
	VARIANT_FILES,
	adapt,
	concreteFonts,
	edgeContrast,
	ico,
	liveText,
	logoVariants,
	mapPaints,
	mono,
	paintsOf,
	parseArt,
	renderPng,
	serialize,
	squareMark,
	wrap
} from './logo-variants.ts';

const halde = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');
const bakery = readFileSync('fixtures/site/logo.svg', 'utf8');
const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const colors = draft.chosen.colors!;
const fonts = draft.chosen.fonts!;

const svg = (body: string, attrs = 'viewBox="0 0 100 100"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;

/** Width and height from a PNG's header. */
const size = (png: Uint8Array) => {
	const view = new DataView(png.buffer, png.byteOffset);
	return [view.getUint32(16), view.getUint32(20)];
};

const hexes = (text: string) => [...text.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase());

describe('parseArt', () => {
	it('takes the area from viewBox, or from width and height', () => {
		expect(parseArt(svg('<path d="M0 0h10v10z"/>', 'viewBox="5 5 50 40"')).box).toEqual({ x: 5, y: 5, width: 50, height: 40 });
		expect(parseArt(svg('<path d="M0 0h10v10z"/>', 'width="64px" height="32"')).box).toEqual({ x: 0, y: 0, width: 64, height: 32 });
	});

	it('drops a rectangle that only paints the background', () => {
		const art = parseArt(svg('<rect width="100%" height="100%" fill="#fff"/><circle cx="50" cy="50" r="20"/>'));
		expect(art.inner).not.toContain('<rect');
		const kept = parseArt(svg('<rect x="10" y="10" width="20" height="20" fill="#fff"/><circle cx="50" cy="50" r="20"/>'));
		expect(kept.inner).toContain('<rect');
	});

	it('refuses what is not an SVG', () => {
		expect(() => parseArt('<html></html>')).toThrow(/not an SVG/);
	});
});

describe('mapPaints', () => {
	const red = () => ({ mode: 'rgb' as const, r: 1, g: 0, b: 0 });

	it('swaps fills given as attributes, in style, in a <style> block and on gradient stops', () => {
		const out = mapPaints(
			'<style>.a{fill:#123456} .b { stroke: blue !important }</style><path fill="#000"/><path style="fill: green; opacity: .5"/><stop stop-color="#abcdef"/>',
			red
		);
		expect(out).toContain('.a{fill:#ff0000}');
		expect(out).toContain('stroke: #ff0000 !important');
		expect(out).toContain('fill="#ff0000"');
		expect(out).toContain('fill: #ff0000; opacity: .5');
		expect(out).toContain('stop-color="#ff0000"');
	});

	it('leaves none, gradient references, currentColor and the letters of a text alone', () => {
		const out = mapPaints('<path fill="none" stroke="url(#g)"/><path fill="currentColor"/><text fill="#000">fill="#000"</text>', red);
		expect(out).toContain('fill="none" stroke="url(#g)"');
		expect(out).toContain('fill="currentColor"');
		expect(out).toContain('<text fill="#ff0000">fill="#000"</text>');
	});
});

describe('single colour', () => {
	it('turns a light shape inside the logo into a cut-out', () => {
		const art = parseArt(bakery);
		const out = serialize(mono(art, '#000000'));
		// The cream leaf hides, the red circle and the dark text show.
		expect(out).toMatch(/<path d="M24 10[^>]*fill="#000000"/);
		expect(out).toMatch(/<circle[^>]*fill="#ffffff"/);
		expect(out).toMatch(/<text[^>]*fill="#ffffff"/);
		expect(out).toContain('<rect x="0" y="0" width="220" height="48" fill="#000000" mask="url(#logo-mono)"/>');
	});

	it('keeps a fill inherited from a group or from the root', () => {
		const out = serialize(mono(parseArt(svg('<g fill="#123456"><path d="M0 0h10v10z"/></g>', 'viewBox="0 0 10 10" fill="#654321"')), '#ffffff'));
		expect(out).toContain('<g fill="#ffffff">');
		expect(out).not.toContain('#123456');
		expect(out).not.toContain('#654321');
	});

	it('shows every shape of a logo that is light all over', () => {
		const out = serialize(mono(parseArt(svg('<path fill="#ffffff" d="M0 0h10v10z"/>')), '#000000'));
		expect(out).toContain('<path fill="#ffffff"');
	});

	it('gives the mask an id the logo does not use', () => {
		const out = serialize(mono(parseArt(svg('<path id="logo-mono" d="M0 0h10v10z"/>')), '#000000'));
		expect(out).toContain('mask="url(#logo-mono-2)"');
	});
});

describe('on dark', () => {
	const dark = '#1b1916';

	it('lifts the parts that would vanish and keeps the ones that read', () => {
		const out = serialize(adapt(parseArt(bakery), dark));
		const text = out.match(/<text[^>]*fill="(#[0-9a-f]{6})"/)![1];
		expect(wcagContrast(text, dark)).toBeGreaterThanOrEqual(3);
		expect(out).toContain('fill="#b4472b"');
		expect(out).toContain('fill="#f6efe4"');
	});

	it('gives a shape without a fill (black by default) a light one', () => {
		const out = serialize(adapt(parseArt(svg('<path d="M10 10h80v80z"/>')), dark));
		const fill = out.match(/<svg[^>]*\sfill="(#[0-9a-f]{6})"/)![1];
		expect(wcagContrast(fill, dark)).toBeGreaterThanOrEqual(3);
	});

	it('makes every colour of the Halde drawing read on the dark background', () => {
		const out = serialize(adapt(parseArt(halde), dark));
		for (const colour of hexes(out)) expect(wcagContrast(colour, dark)).toBeGreaterThanOrEqual(2.99);
		// Its black outline vanishes; the green and red parts alone do not carry it.
		expect(edgeContrast(parseArt(halde), dark)).toBeLessThan(0.85);
		expect(edgeContrast(adapt(parseArt(halde), dark), dark)).toBeGreaterThan(0.85);
	});
});

describe('edgeContrast', () => {
	it('does not count a cream cut-out inside a red mark against a cream background', () => {
		expect(edgeContrast(parseArt(bakery), '#fbf8f2')).toBeGreaterThan(0.85);
	});
});

describe('squareMark', () => {
	it('cuts the mark beside a wordmark to a square and leaves out the text', () => {
		const mark = squareMark(parseArt(bakery))!;
		expect(mark.inner).not.toContain('<text');
		expect(mark.box.width).toBeCloseTo(mark.box.height);
		expect(mark.box.width).toBeGreaterThan(36);
		expect(mark.box.width).toBeLessThan(45);
		expect(mark.box.x + mark.box.width / 2).toBeCloseTo(24, 0);
	});

	it('has nothing for a wordmark, set or drawn', () => {
		expect(squareMark(parseArt(svg('<text x="0" y="20">Name</text>', 'viewBox="0 0 100 30"')))).toBeUndefined();
		expect(squareMark(parseArt(svg('<path d="M0 0h300v20H0z"/>', 'viewBox="0 0 300 20"')))).toBeUndefined();
	});
});

describe('helpers', () => {
	it('reads live text with entities decoded', () => {
		expect(liveText(parseArt(bakery))).toBe('Lumen & Rye');
	});

	it('names a real face for generic families', () => {
		const out = concreteFonts(`<text font-family="Georgia, 'Times New Roman', serif">a</text>`);
		expect(out).not.toMatch(/Georgia|serif"/);
	});

	it('wraps and shortens lines', () => {
		const measure = (line: string) => line.length;
		expect(wrap('one two three four', 9, measure, 3)).toEqual(['one two', 'three', 'four']);
		expect(wrap('one two three four', 9, measure, 2)).toEqual(['one two', 'three…']);
	});

	it('writes an .ico header that points at each image', () => {
		const png = renderPng(svg('<circle cx="50" cy="50" r="40"/>'), 16);
		const file = ico([{ size: 16, png }]);
		const view = new DataView(file.buffer);
		expect([view.getUint16(2, true), view.getUint16(4, true), file[6], view.getUint32(14, true), view.getUint32(18, true)]).toEqual([1, 1, 16, png.byteLength, 22]);
	});

	it('counts the default black among the paints', () => {
		expect(paintsOf(parseArt(svg('<path d="M0 0h1v1z"/>'))).length).toBe(1);
	});
});

describe('logoVariants', () => {
	const cases = {
		'an F13 drawing': { svg: halde, name: 'Halde', tagline: 'Your cellar is full enough.' },
		'a mark with live text': { svg: bakery, name: 'Lumen & Rye', tagline: 'Slow bread, baked before sunrise.' }
	};
	for (const [what, input] of Object.entries(cases))
		it(`makes every file for ${what}`, () => {
			const all = logoVariants({ ...input, colors, heading: fonts.heading, body: fonts.body });
			expect(Object.keys(all).sort()).toEqual([...VARIANT_FILES].sort());
			const sizes: Record<string, number[]> = {
				'favicon-32.png': [32, 32],
				'apple-touch-icon.png': [180, 180],
				'icon-192.png': [192, 192],
				'icon-512.png': [512, 512],
				'avatar.png': [800, 800],
				'og-image.png': [1200, 630]
			};
			for (const [file, expected] of Object.entries(sizes)) expect(size(all[file as keyof typeof all].body as Uint8Array)).toEqual(expected);
			for (const file of ['logo-mono-black.svg', 'logo-mono-white.svg', 'logo-on-dark.svg', 'favicon.svg'] as const) {
				const text = all[file].body as string;
				expect(() => renderPng(text, 64)).not.toThrow();
				expect(text).not.toMatch(/<script|\son\w+\s*=/i);
			}
			const zip = unzipSync(all['logos.zip'].body as Uint8Array);
			expect(Object.keys(zip).sort()).toEqual(['README.md', ...VARIANT_FILES.filter((file) => file !== 'logos.zip')].sort());
			expect(new TextDecoder().decode(zip['README.md'])).toContain(input.name);
		});

	it('gives the favicon a dark version when the light one would vanish on a dark tab', () => {
		const all = logoVariants({ svg: halde, name: 'Halde', colors, heading: fonts.heading, body: fonts.body });
		expect(all['favicon.svg'].body).toContain('prefers-color-scheme: dark');
	});

	it('uses a monogram for a wordmark', () => {
		const wordmark = svg('<text x="0" y="24" font-size="24">Wordly</text>', 'viewBox="0 0 120 30"');
		const all = logoVariants({ svg: wordmark, name: 'Wordly', colors, heading: fonts.heading, body: fonts.body });
		expect(all['favicon.svg'].body).toMatch(/>W<\/text>/);
	});
});
