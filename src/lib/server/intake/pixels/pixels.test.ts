// Tests for measuring pictures: colours, the layout of a logo, cleaning SVG, opening files.
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { artworkMask, background, colorWord, dominantColors, shareLightOnWhite, snapTo, tone, transparency, withoutBlends, type Pixels } from './colors.ts';
import { gifFrames, openPicture, renderSvg, sniff } from './decode.ts';
import { logoLayout } from './layout.ts';
import { cleanSvg, svgColors, svgSize, svgText, svgTitle } from './svg.ts';
import { LOGO_FILE } from '#lib/existing-fixture.ts';

/** A picture drawn for the test, as pixels and as encoded bytes. */
function drawn(width: number, height: number, paint: (context: ReturnType<ReturnType<typeof createCanvas>['getContext']>) => void) {
	const canvas = createCanvas(width, height);
	const context = canvas.getContext('2d');
	paint(context);
	const pixels: Pixels = { width, height, data: context.getImageData(0, 0, width, height).data };
	return { canvas, pixels };
}

const FIXTURE_LOGO = readFileSync(LOGO_FILE, 'utf8');

describe('colours', () => {
	it('finds flat colours with their shares, exactly as drawn', () => {
		const { pixels } = drawn(100, 100, (c) => {
			c.fillStyle = '#f3ead9';
			c.fillRect(0, 0, 100, 100);
			c.fillStyle = '#b4472b';
			c.fillRect(0, 0, 50, 50);
		});
		const colors = dominantColors(pixels);
		expect(colors).toEqual([
			{ hex: '#f3ead9', share: 0.75 },
			{ hex: '#b4472b', share: 0.25 }
		]);
		expect(tone(pixels).tone).toBe('light');
	});

	it('names colours in plain words', () => {
		expect(colorWord('#ffffff')).toBe('white');
		expect(colorWord('#000000')).toBe('black');
		expect(colorWord('#b4472b')).toBe('red');
		expect(colorWord('#f6efe4')).toBe('cream');
		expect(colorWord('#2b211b')).toBe('dark brown');
		expect(colorWord('#1d4ed8')).toBe('blue');
		expect(colorWord('#16a34a')).toBe('green');
		expect(colorWord('#facc15')).toBe('yellow');
	});

	it('tells transparency, background and light artwork apart', () => {
		const cutOut = drawn(60, 60, (c) => {
			c.fillStyle = '#ffffff';
			c.fillRect(15, 15, 30, 30);
		});
		expect(transparency(cutOut.pixels).clearEdges).toBe(true);
		expect(background(cutOut.pixels)).toBeUndefined();
		expect(shareLightOnWhite(cutOut.pixels)).toBe(1);

		const onWhite = drawn(60, 60, (c) => {
			c.fillStyle = '#ffffff';
			c.fillRect(0, 0, 60, 60);
			c.fillStyle = '#1d4ed8';
			c.fillRect(15, 15, 30, 30);
		});
		expect(transparency(onWhite.pixels)).toEqual({ share: 0, clearEdges: false });
		const ground = background(onWhite.pixels);
		expect(ground?.hex).toBe('#ffffff');
		const mask = artworkMask(onWhite.pixels, ground);
		expect(mask.reduce((sum, v) => sum + v, 0)).toBe(900);
		expect(dominantColors(onWhite.pixels, { include: (p) => mask[p] === 1 })).toEqual([{ hex: '#1d4ed8', share: 1 }]);
	});

	it('prefers a declared colour to a measured one that looks the same', () => {
		expect(snapTo([{ hex: '#b5482c', share: 0.4 }, { hex: '#00ff00', share: 0.1 }], ['#B4472B'])).toEqual([
			{ hex: '#b4472b', share: 0.4 },
			{ hex: '#00ff00', share: 0.1 }
		]);
	});
});

describe('layout', () => {
	const mask = (pixels: Pixels) => artworkMask(pixels);

	it('reads the fixture logo as a mark with the name', () => {
		const pixels = renderSvg(FIXTURE_LOGO, 512);
		expect(logoLayout(mask(pixels), pixels.width, pixels.height, true)).toBe('both');
	});

	it('reads a lone shape as a mark and a row of letters as a wordmark', () => {
		const mark = drawn(200, 200, (c) => {
			c.fillStyle = '#b4472b';
			c.beginPath();
			c.arc(100, 100, 80, 0, Math.PI * 2);
			c.fill();
		}).pixels;
		expect(logoLayout(mask(mark), 200, 200)).toBe('mark');

		const word = drawn(600, 120, (c) => {
			c.fillStyle = '#222222';
			// Seven letters as bars with letter spacing.
			for (let i = 0; i < 7; i++) c.fillRect(20 + i * 80, 20, 60, 80);
		}).pixels;
		expect(logoLayout(mask(word), 600, 120)).toBe('wordmark');

		const both = drawn(700, 120, (c) => {
			c.fillStyle = '#b4472b';
			c.fillRect(10, 10, 100, 100);
			c.fillStyle = '#222222';
			for (let i = 0; i < 6; i++) c.fillRect(150 + i * 85, 35, 70, 50);
		}).pixels;
		expect(logoLayout(mask(both), 700, 120)).toBe('both');

		const stacked = drawn(400, 300, (c) => {
			c.fillStyle = '#b4472b';
			c.fillRect(140, 10, 120, 120);
			c.fillStyle = '#222222';
			for (let i = 0; i < 6; i++) c.fillRect(20 + i * 62, 200, 50, 40);
		}).pixels;
		expect(logoLayout(mask(stacked), 400, 300)).toBe('both');

		expect(logoLayout(new Uint8Array(100), 10, 10)).toBeUndefined();
	});
});

describe('svg', () => {
	it('keeps the fixture logo as it is and reads it', () => {
		const { svg, removed } = cleanSvg(FIXTURE_LOGO);
		expect(removed).toEqual([]);
		expect(svgSize(svg)).toEqual({ width: 220, height: 48 });
		expect(svgColors(svg)).toEqual(['#b4472b', '#f6efe4', '#2b211b']);
		expect(svgText(svg)).toEqual({ words: ['Lumen & Rye'], families: ['Georgia', 'Times New Roman', 'serif'] });
		expect(svgTitle(svg)).toBe('Lumen & Rye');
	});

	it('takes out scripts, event attributes and editor leftovers', () => {
		const dirty = `<?xml version="1.0"?>
<!-- Generator: Some Editor -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" viewBox="0 0 10 10" onload="alert(1)" inkscape:version="1.3">
<metadata><rdf>whatever</rdf></metadata>
<sodipodi:namedview id="n" pagecolor="#ffffff"/>
<script>alert(2)</script>
<rect width="10" height="10" fill="#123456" onclick='steal()'/>
</svg>`;
		const { svg, removed } = cleanSvg(dirty);
		expect(svg).not.toMatch(/script|onload|onclick|inkscape|sodipodi|metadata|<!--|<\?xml|DOCTYPE/i);
		expect(removed).toEqual(expect.arrayContaining(['a script', 'event attributes', 'editor metadata']));
		expect(svgColors(svg)).toEqual(['#123456']);
	});

	it('takes out event attributes that follow a slash instead of a space', () => {
		const { svg, removed } = cleanSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect/onclick="steal()" width="5" height="5" fill="#123456"/><g/onmouseover=alert(1)><rect width="2" height="2"/></g></svg>');
		expect(svg).not.toMatch(/onclick|onmouseover|steal|alert/i);
		expect(removed).toContain('event attributes');
	});

	it('refuses SVGs that load from outside, wrap a picture or do not parse', () => {
		expect(() => cleanSvg('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a.png"/></svg>')).toThrow(/outside/);
		expect(() => cleanSvg('<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,AAAA"/></svg>')).toThrow(/only wraps a picture/);
		expect(() => cleanSvg('<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(x.css);</style></svg>')).toThrow(/outside/);
		expect(() => cleanSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>')).toThrow(/not a valid SVG/);
		expect(() => cleanSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect/>')).toThrow(/closing/);
		expect(() => cleanSvg('hello')).toThrow(/not an SVG/);
	});

	it('allows references inside the file', () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="rgb(0, 0, 255)"/></linearGradient><rect id="r" width="10" height="10"/></defs><use xlink:href="#r" fill="url(#g)"/></svg>';
		expect(cleanSvg(svg).svg).toBe(svg);
		expect(svgColors(svg)).toEqual(['#ff0000', '#0000ff']);
	});
});

describe('decode', () => {
	it('knows formats by their bytes and explains the ones it cannot read', async () => {
		const { canvas } = drawn(30, 20, (c) => {
			c.fillStyle = '#b4472b';
			c.fillRect(0, 0, 30, 20);
		});
		expect(sniff(await canvas.encode('png'))).toEqual({ format: 'png' });
		expect(sniff(await canvas.encode('jpeg', 90))).toEqual({ format: 'jpeg' });
		expect(sniff(await canvas.encode('webp', 90))).toEqual({ format: 'webp' });
		expect(sniff(Buffer.from(FIXTURE_LOGO))).toEqual({ format: 'svg' });
		expect(sniff(Buffer.from('%PDF-1.7'))).toMatchObject({ problem: expect.stringMatching(/PDF/) });
		const heic = Buffer.alloc(16);
		heic.write('ftypheic', 4, 'latin1');
		expect(sniff(heic)).toMatchObject({ problem: expect.stringMatching(/HEIC/) });
	});

	it('opens a picture at measuring size and refuses a damaged one', async () => {
		const { canvas } = drawn(2000, 1000, (c) => {
			c.fillStyle = '#1d4ed8';
			c.fillRect(0, 0, 2000, 1000);
		});
		const bytes = await canvas.encode('jpeg', 90);
		const picture = await openPicture(bytes, 'big.jpg');
		expect([picture.width, picture.height, picture.pixels.width, picture.pixels.height]).toEqual([2000, 1000, 512, 256]);
		const preview = await picture.preview(320);
		expect(sniff(preview)).toEqual({ format: 'webp' });
		await expect(openPicture(bytes.subarray(0, 200), 'cut.jpg')).rejects.toThrow(/damaged or cut off/);
	});

	it('counts the frames of a GIF', async () => {
		const { canvas } = drawn(4, 4, (c) => c.fillRect(0, 0, 4, 4));
		expect(gifFrames(await canvas.encode('gif'))).toBe(1);
	});
});

describe('blends', () => {
	it('folds edge shades into the colours they come from', () => {
		const colors = [
			{ hex: '#1d4ed8', share: 0.8 },
			{ hex: '#8ea6eb', share: 0.1 }, // halfway between the blue and white
			{ hex: '#f2c14e', share: 0.1 }
		];
		expect(withoutBlends(colors, { ground: '#ffffff' })).toEqual([
			{ hex: '#1d4ed8', share: 0.9 },
			{ hex: '#f2c14e', share: 0.1 }
		]);
		expect(withoutBlends(colors, { ground: '#ffffff', keep: ['#8ea6eb'] })).toHaveLength(3);
	});
});
