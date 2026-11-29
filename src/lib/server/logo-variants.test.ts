import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { wcagContrast } from 'culori';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import {
	VARIANT_FILES,
	adapt,
	concreteFonts,
	drawableOnly,
	edgeContrast,
	forLightGround,
	isRaster,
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
	variantGaps,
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

describe('versions for the two grounds', () => {
	// A palette as the real brands have it: an off-white page and a near-black dark mode.
	const telli = {
		...colors,
		light: { ...colors.light, background: '#fcfaf5', foreground: '#252525' },
		dark: { ...colors.dark, background: '#171717', foreground: '#fafafa' }
	};
	const wordmark = svg('<path d="M10 10h80v30H10z" fill="#252525"/><path d="M10 50h30v30H10z" fill="#252525"/>');
	const ground = (file: 'logo-on-dark.svg' | 'logo-on-light.svg', palette = telli) =>
		file === 'logo-on-dark.svg' ? (palette.dark.background as string) : (palette.light.background as string);

	it('sets a dark logo in the brand\'s own light colour on the dark ground, and measures it', () => {
		const all = logoVariants({ svg: wordmark, name: 'telli', colors: telli, heading: fonts.heading, body: fonts.body });
		const dark = all['logo-on-dark.svg'].body as string;
		expect(hexes(dark)).toContain('#fcfaf5');
		expect(hexes(dark)).not.toContain('#252525');
		expect(edgeContrast(parseArt(dark), ground('logo-on-dark.svg'))).toBeGreaterThanOrEqual(0.85);
		// On light it reads as it is.
		expect(hexes(all['logo-on-light.svg'].body as string)).toContain('#252525');
	});

	it('makes a light logo a version for the light ground (symmetry)', () => {
		const white = svg('<path d="M10 10h80v80H10z"/>', 'viewBox="0 0 100 100" fill="currentColor" color="#ffffff"');
		const all = logoVariants({ svg: white, name: 'Linear', colors: telli, heading: fonts.heading, body: fonts.body });
		const light = all['logo-on-light.svg'].body as string;
		expect(light).toContain('#252525');
		expect(edgeContrast(parseArt(light), ground('logo-on-light.svg'))).toBeGreaterThanOrEqual(0.85);
		expect(edgeContrast(parseArt(all['logo-on-dark.svg'].body as string), ground('logo-on-dark.svg'))).toBeGreaterThanOrEqual(0.85);
	});

	it('inks only the colours on the edge of a badge, keeping its light panel', () => {
		const badge = svg(
			'<style>.a{fill:#B58C35}.b{fill:#FFFFFF}.c{fill:#164194}</style><rect x="0" y="0" class="a" width="85" height="85"/><rect x="3.7" y="3.7" class="b" width="77.7" height="77.7"/><path class="c" d="M20 20h40v40H20z"/>',
			'viewBox="0 0 85 85"'
		);
		const all = logoVariants({ svg: badge, name: 'Ritter', colors: telli, heading: fonts.heading, body: fonts.body });
		const light = (all['logo-on-light.svg'].body as string).toLowerCase();
		expect(light).toContain('#ffffff');
		expect(light).toContain('#164194');
		expect(light).not.toContain('#b58c35');
	});

	it('makes what it can from a picture and says why the rest is left out', () => {
		const pixel = renderPng(svg('<rect width="100" height="100" fill="#7a1f3d"/>'), 64);
		const picture = svg(`<image href="data:image/png;base64,${Buffer.from(pixel).toString('base64')}" width="100" height="100"/>`);
		const all = logoVariants({ svg: picture, name: 'Prufrock', colors: telli, heading: fonts.heading, body: fonts.body });
		expect(all['logo-mono-black.svg'].unavailable).toMatch(/picture/);
		expect(all['logo-mono-white.svg'].unavailable).toMatch(/picture/);
		expect(size(all['icon-512.png'].body as Uint8Array)).toEqual([512, 512]);
		expect(size(all['og-image.png'].body as Uint8Array)).toEqual([1200, 630]);
		const zip = unzipSync(all['logos.zip'].body as Uint8Array);
		expect(Object.keys(zip)).not.toContain('logo-mono-black.svg');
		expect(new TextDecoder().decode(zip['README.md'])).toContain('## Not in this pack');
		expect(variantGaps(picture, telli)['logo-mono-white.svg']).toMatch(/picture/);
	});
});

describe('nothing from the disk', () => {
	it('draws no file the SVG names by path, and keeps a picture carried in it', () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-other-brand-'));
		const secret = path.join(dir, 'secret.png');
		writeFileSync(secret, renderPng(svg('<rect width="100" height="100" fill="#ff0000"/>'), 100));
		const pixelsOf = (png: Uint8Array) => {
			let opaque = 0;
			const image = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><image href="data:image/png;base64,${Buffer.from(png).toString('base64')}" width="64" height="64"/></svg>`).render();
			for (let i = 3; i < image.pixels.length; i += 4) if (image.pixels[i] > 0) opaque++;
			return opaque;
		};
		for (const ref of [secret, `file://${secret}`, path.relative(process.cwd(), secret)]) {
			const named = svg(`<image href="${ref}" width="100" height="100"/><image xlink:href="${ref}" width="100" height="100"/>`, 'viewBox="0 0 100 100" xmlns:xlink="http://www.w3.org/1999/xlink"');
			expect(drawableOnly(named)).not.toContain(ref);
			expect(pixelsOf(renderPng(named, 64)), ref).toBe(0);
		}
		const carried = svg(`<image href="data:image/png;base64,${readFileSync(secret).toString('base64')}" width="100" height="100"/>`);
		expect(pixelsOf(renderPng(carried, 64))).toBeGreaterThan(1000);
		rmSync(dir, { recursive: true, force: true });
	});
});

describe('the marks adoption leaves on a logo', () => {
	it('takes a raster from data-raster, and says on each version the ground it is for', () => {
		const pixel = renderPng(svg('<rect width="100" height="100" fill="#7a1f3d"/>'), 64);
		const marked = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" data-raster="true" data-ground="light"><image href="data:image/png;base64,${Buffer.from(pixel).toString('base64')}" width="100" height="100"/></svg>`;
		expect(isRaster(parseArt(marked))).toBe(true);
		expect(isRaster(parseArt(svg('<image href="#x"/>', 'viewBox="0 0 100 100" data-raster="false"')))).toBe(false);
		const all = logoVariants({ svg: svg('<path d="M10 10h80v80H10z" fill="#252525"/>', 'viewBox="0 0 100 100" data-ground="light"'), name: 'Halde', colors, heading: fonts.heading, body: fonts.body });
		expect(all['logo-on-dark.svg'].body).toContain('data-ground="dark"');
		expect(all['logo-on-light.svg'].body).toContain('data-ground="light"');
		expect(all['logo-mono-white.svg'].body).toContain('data-ground="dark"');
		expect(all['logo-on-dark.svg'].body).not.toContain('data-ground="light"');
	});
});

describe('a vivid logo on its own light ground', () => {
	it('stays itself when 85% of it differs from the page by 1.8 to 1, though under 3 to 1', () => {
		// Fizzle: orange and teal on cream; #FF821F on #FCFAF7 is 2.38 to 1.
		const cream = { ...colors, light: { ...colors.light, background: '#fcfaf7', foreground: '#1c1917' } };
		const mark = svg('<circle cx="40" cy="50" r="30" fill="#ff821f"/><circle cx="70" cy="50" r="20" fill="#0f766e"/>');
		const all = logoVariants({ svg: mark, name: 'Fizzle', colors: cream, heading: fonts.heading, body: fonts.body });
		const light = (all['logo-on-light.svg'].body as string).toLowerCase();
		expect(light).toContain('#ff821f');
		expect(light).not.toContain('#1c1917');
		// The black one-colour version stays in the pack as an option.
		expect(all['logo-mono-black.svg'].unavailable).toBeUndefined();
		// A pale logo still is not itself on the light page.
		const pale = logoVariants({ svg: svg('<circle cx="50" cy="50" r="40" fill="#f3efe6"/>'), name: 'Pale', colors: cream, heading: fonts.heading, body: fonts.body });
		expect((pale['logo-on-light.svg'].body as string).toLowerCase()).not.toContain('#f3efe6');
	});
});

describe('logos from the real brands taken to sign-off', () => {
	const white = { ...colors, light: { ...colors.light, background: '#ffffff', foreground: '#090a0c' } };
	// Ritter Sport's shape: a gold frame, a white panel inside it, the name in blue.
	const badge = (root = '') =>
		svg(
			'<rect x="0" y="0" width="85" height="85" fill="#B58C35"/><rect x="3.7" y="3.7" width="77.7" height="77.7" fill="#FFFFFF"/><path d="M20 30h45v25H20z" fill="#164194"/>',
			`viewBox="0 0 85 85"${root}`
		);

	it('keeps the white panel of a framed badge made for light grounds, in logo-on-light and logo.png', () => {
		for (const logo of [badge(' data-ground="light"'), badge()]) {
			const all = logoVariants({ svg: logo, name: 'Ritter Sport', colors: white, heading: fonts.heading, body: fonts.body });
			const light = (all['logo-on-light.svg'].body as string).toLowerCase();
			expect(light).toContain('#ffffff');
			const panel = light.match(/<rect x="3\.7"[^>]*>/)?.[0] ?? '';
			expect(panel).toContain('#ffffff');
			expect(forLightGround(logo, white).toLowerCase().match(/<rect x="3\.7"[^>]*>/)?.[0]).toContain('#ffffff');
		}
	});

	it('takes a picture made for light grounds as its own light version', () => {
		const pixel = renderPng(svg('<rect width="100" height="100" fill="#ffffff"/><circle cx="50" cy="50" r="20" fill="#e5e5e5"/>'), 64);
		const rabbit = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" data-raster="true" data-ground="light"><image href="data:image/png;base64,${Buffer.from(pixel).toString('base64')}" width="100" height="100"/></svg>`;
		const all = logoVariants({ svg: rabbit, name: 'Prufrock', colors: white, heading: fonts.heading, body: fonts.body });
		expect(all['logo-on-light.svg'].unavailable).toBeUndefined();
		expect(all['logo-on-light.svg'].body).toContain('data:image/png');
	});

	it('draws the monogram of a light brand colour with its letter on the avatar and its own tile on the icons', () => {
		// Klarna's shape: a wordmark (so the icons show a monogram) and a light pink brand colour.
		const pink = { ...white, light: { ...white.light, primary: '#ffa8cd', 'primary-foreground': '#0b051d' } };
		const wordmark = svg('<text x="0" y="24" font-size="24">Klarna</text>', 'viewBox="0 0 120 30"');
		const all = logoVariants({ svg: wordmark, name: 'Klarna', colors: pink, heading: fonts.heading, body: fonts.body });
		const share = (png: Uint8Array, hex: string) => {
			const image = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><image href="data:image/png;base64,${Buffer.from(png).toString('base64')}" width="100" height="100"/></svg>`).render();
			const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
			let near = 0;
			for (let i = 0; i < image.pixels.length; i += 4)
				if (Math.abs(image.pixels[i] - r) + Math.abs(image.pixels[i + 1] - g) + Math.abs(image.pixels[i + 2] - b) < 30) near++;
			return near / (image.pixels.length / 4);
		};
		const avatar = all['avatar.png'].body as Uint8Array;
		expect(share(avatar, '#ffa8cd')).toBeGreaterThan(0.5);
		expect(share(avatar, '#0b051d')).toBeGreaterThan(0.01);
		expect(share(all['icon-512.png'].body as Uint8Array, '#ffa8cd')).toBeGreaterThan(0.3);
	});
});
