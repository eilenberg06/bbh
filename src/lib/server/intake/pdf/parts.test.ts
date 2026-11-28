// Unit tests for the pure parts of the PDF reader: font names, colours, lines of text, the drawing and logos.
import { describe, expect, it } from 'vitest';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { colorList, pixelColors, printedColors } from './colors.ts';
import { faceOfName, fontsNamed, fontsUsed, mergeFonts } from './fonts.ts';
import { readGraphics, type Matrix } from './graphics.ts';
import { logoCandidates, logoKind, logoSvg } from './logos.ts';
import { copyOf, documentText, linesOf, type Line, type Run } from './text.ts';

const run = (text: string, x: number, y: number, size = 10, eol = true): Run => ({ text, font: 'f1', size, x, y, width: text.length * size * 0.5, eol });

describe('font names', () => {
	it('turns PostScript names into families, weights and slants', () => {
		expect(faceOfName('BAAAAA+DMSans9pt-Regular')).toEqual({ family: 'DM Sans', weight: 400, italic: false });
		expect(faceOfName('CAAAAA+Fraunces-SemiBold')).toEqual({ family: 'Fraunces', weight: 600, italic: false });
		expect(faceOfName('TimesNewRomanPS-BoldItalicMT')).toEqual({ family: 'Times New Roman', weight: 700, italic: true });
		expect(faceOfName('ArialMT')).toEqual({ family: 'Arial', weight: undefined, italic: false });
		expect(faceOfName('Helvetica-Oblique')).toEqual({ family: 'Helvetica', weight: undefined, italic: true });
		expect(faceOfName('HelveticaNeueLight')).toEqual({ family: 'Helvetica Neue', weight: 300, italic: false });
		expect(faceOfName('AAAAAA+DejaVuSansMono').family).toBe('DejaVu Sans Mono');
		expect(faceOfName('Inter-ExtraBold').weight).toBe(800);
	});

	it('counts letters per family and tells headings from body text', () => {
		const fonts = fontsUsed([
			{ postscript: 'A+DMSans-Regular', size: 10, letters: 400 },
			{ postscript: 'B+DMSans-Bold', size: 10, letters: 40 },
			{ postscript: 'C+Fraunces-SemiBold', size: 32, letters: 60 },
			{ postscript: 'D+LiberationSerif', size: 24, letters: 20 },
			{ postscript: 'E+JetBrainsMono-Regular', size: 9, letters: 30 }
		]);
		expect(fonts.map((font) => [font.family, font.role])).toEqual([
			['DM Sans', 'body'],
			['Fraunces', 'heading'],
			['JetBrains Mono', 'mono'],
			// A system face keeps no role that a real face already has.
			['Liberation Serif', undefined]
		]);
		expect(fonts[0].weights).toEqual([400, 700]);
		expect(fonts[0].where).toContain('440 letters');
	});

	it('finds faces a guideline names in words, with weights and roles', () => {
		const named = fontsNamed('Headlines are set in Fraunces Semibold. Text and interface are set in DM Sans Regular and Bold.\nWe use Instagram a lot.');
		expect(named).toEqual([
			expect.objectContaining({ family: 'Fraunces', weights: [600], role: 'heading' }),
			expect.objectContaining({ family: 'DM Sans', weights: [400, 700], role: 'body' })
		]);
		expect(fontsNamed('Our primary typeface is Inter. Code is set in IBM Plex Mono.').map((font) => font.family)).toEqual(['Inter', 'IBM Plex Mono']);
		expect(fontsNamed('Headlines use Inter Bold.')).toEqual([expect.objectContaining({ family: 'Inter', weights: [700], role: 'heading' })]);
		expect(fontsNamed('The fonts are set in the usual way.')).toEqual([]);
	});

	it('merges named faces into measured ones; a named face takes its role from a stand-in', () => {
		const used = fontsUsed([
			{ postscript: 'LiberationSans', size: 10, letters: 100 },
			{ postscript: 'LiberationSerif-Bold', size: 30, letters: 30 }
		]);
		const merged = mergeFonts(used, fontsNamed('Headlines use Inter Bold. Body text is set in Liberation Sans.'));
		expect(merged.map((font) => [font.family, font.role])).toEqual([
			['Liberation Sans', 'body'],
			['Liberation Serif', undefined],
			['Inter', 'heading']
		]);
		expect(merged[0].where).toContain('also named in the text');
	});
});

describe('colours', () => {
	const lines: Line[] = [
		{ text: 'Colours', page: 1, size: 30, x: 36, y: 240 },
		{ text: 'Crust rust', page: 1, size: 10, x: 45, y: 280 },
		{ text: '#B4472B', page: 1, size: 10, x: 45, y: 295 },
		{ text: 'Oven ink', page: 1, size: 10, x: 174, y: 280 },
		{ text: '#2B211B', page: 1, size: 10, x: 174, y: 295 },
		{ text: 'Moss: RGB 94 107 58 / CMYK 12 0 46 58', page: 2, size: 10, x: 36, y: 100 },
		{ text: 'Our rust red is #b4472b, always.', page: 2, size: 10, x: 36, y: 120 },
		{ text: '#fff', page: 2, size: 10, x: 300, y: 500 }
	];

	it('reads codes and the names printed beside or above them', () => {
		expect(printedColors(lines)).toEqual([
			{ hex: '#b4472b', page: 1, name: 'Crust rust' },
			{ hex: '#2b211b', page: 1, name: 'Oven ink' },
			{ hex: '#5e6b3a', page: 2, name: 'Moss' },
			{ hex: '#ffffff', page: 2 }
		]);
	});

	it('weights painted colours by area, merges near ones and names them from the print', () => {
		const colors = colorList(
			[
				{ hex: '#f6efe4', area: 9000, kind: 'shapes', page: 1 },
				{ hex: '#b4472b', area: 500, kind: 'shapes', page: 1 },
				{ hex: '#b5482c', area: 100, kind: 'shapes', page: 2 },
				{ hex: '#2b211b', area: 300, kind: 'text', page: 1 },
				{ hex: '#0000ee', area: 10, kind: 'text', page: 2 }
			],
			[
				{ hex: '#b4472b', name: 'Crust rust', page: 1 },
				{ hex: '#5e6b3a', name: 'Moss', page: 2 }
			]
		);
		expect(colors).toEqual([
			{ hex: '#b4472b', share: 0.061, name: 'Crust rust', where: 'printed as "Crust rust" on page 1; used in shapes on pages 1, 2' },
			{ hex: '#5e6b3a', share: 0, name: 'Moss', where: 'printed as "Moss" on page 2; not used on the pages' },
			{ hex: '#f6efe4', share: 0.908, where: 'shapes on page 1' },
			{ hex: '#2b211b', share: 0.03, where: 'text on page 1' }
		]);
	});

	it('lists only a few colours of a picture', () => {
		const paints = Array.from({ length: 40 }, (_, i) => ({ hex: `#${(i * 6).toString(16).padStart(2, '0')}40c0`, area: 10, kind: 'pictures' as const, page: 1 }));
		const colors = colorList(paints, []);
		expect(colors.length).toBeGreaterThan(0);
		expect(colors.length).toBeLessThanOrEqual(6);
		expect(colors.reduce((sum, color) => sum + color.share, 0)).toBeCloseTo(1, 1);
	});

	it('buckets pixels and leaves out transparent ones', () => {
		const rgba = new Uint8ClampedArray([180, 71, 43, 255, 180, 71, 43, 255, 0, 0, 0, 0]);
		expect([...pixelColors(rgba)]).toEqual([['#b4442c', 2]]);
	});
});

describe('text', () => {
	it('puts runs into lines, splitting columns and keeping reading order', () => {
		const lines = linesOf(
			[run('Brand ', 36, 100, 32, false), run('guidelines', 140, 100, 32), run('Crust rust', 45, 200, 10, false), run('Oven ink', 174, 200, 10)],
			1
		);
		expect(lines.map((line) => [line.text, line.size])).toEqual([
			['Brand guidelines', 32],
			['Crust rust', 10],
			['Oven ink', 10]
		]);
	});

	it('finds headlines and paragraphs', () => {
		const lines: Line[] = [
			{ text: 'Brand guidelines', page: 1, size: 48, x: 36, y: 60 },
			{ text: 'We write like we talk across the', page: 1, size: 12, x: 36, y: 100 },
			{ text: 'counter: warm, short, a little dry.', page: 1, size: 12, x: 36, y: 115 },
			{ text: '#B4472B', page: 1, size: 12, x: 36, y: 200 },
			{ text: 'Voice', page: 1, size: 30, x: 36, y: 300 }
		];
		expect(copyOf(lines)).toEqual({
			headlines: ['Brand guidelines', 'Voice'],
			body: ['We write like we talk across the counter: warm, short, a little dry.'],
			buttons: []
		});
		const { text, cut } = documentText([lines, [], [{ text: 'Last page', page: 3, size: 12, x: 0, y: 0 }]], 1000, 1000);
		expect(text).toBe('Page 1\nBrand guidelines\nWe write like we talk across the counter: warm, short, a little dry.\n#B4472B\nVoice\n\nPage 3\nLast page');
		expect(cut).toBe(false);
		expect(documentText([lines], 30, 1000).cut).toBe(true);
	});
});

describe('drawing and logos', () => {
	// A page 600 x 800 points; the view flips the PDF's upward y.
	const view: Matrix = [1, 0, 0, -1, 0, 800];
	const circle = new Float32Array([0, 0, 10, 2, 0, 15, 5, 20, 10, 20, 4]);
	const leaf = new Float32Array([0, 4, 4, 2, 6, 6, 8, 8, 4, 16, 4]);
	const logo = (x: number, y: number) => [
		[OPS.save, null],
		[OPS.transform, [1, 0, 0, 1, x, y]],
		[OPS.setFillRGBColor, ['#0f766e']],
		[OPS.constructPath, [OPS.fill, [circle], new Float32Array([0, 0, 20, 20])]],
		[OPS.setFillRGBColor, ['#99f6e4']],
		[OPS.constructPath, [OPS.fill, [leaf], new Float32Array([4, 4, 16, 16])]],
		[OPS.restore, null]
	];
	const list = (ops: unknown[][]) => ({ fnArray: ops.map((op) => op[0] as number), argsArray: ops.map((op) => op[1] as unknown[]) });

	it('measures painted areas and finds a repeated group as a logo', () => {
		const page = list([
			[OPS.setFillRGBColor, ['#ffffff']],
			[OPS.constructPath, [OPS.fill, [new Float32Array([0, 0, 0, 1, 600, 0, 1, 600, 800, 4])], new Float32Array([0, 0, 600, 800])]],
			...logo(40, 760),
			...logo(300, 400)
		]);
		const graphics = readGraphics(page, view, 1);
		expect(graphics.paints[0]).toEqual({ hex: '#ffffff', area: 480000, kind: 'shapes', page: 1 });
		expect(graphics.paints.filter((paint) => paint.hex === '#0f766e')).toHaveLength(2);
		expect(graphics.groups).toHaveLength(2);
		expect(graphics.groups[0].box).toEqual({ x: 40, y: 20, width: 20, height: 20 });
		const candidates = logoCandidates([{ page: 1, width: 600, height: 800, groups: graphics.groups }]);
		expect(candidates).toHaveLength(1);
		expect(candidates[0].why).toBe('drawn 2 times');
		const svg = logoSvg(candidates[0].group.shapes!, candidates[0].box);
		expect(svg).toContain('fill="#0f766e"');
		expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="[\d. ]+"/);
		expect(svg).not.toMatch(/<(script|text|image)/);
	});

	it('does not take a lone group in the middle of a page, or text without shapes, as a logo', () => {
		const graphics = readGraphics(list(logo(300, 400)), view, 1);
		expect(logoCandidates([{ page: 1, width: 600, height: 800, groups: graphics.groups }])).toEqual([]);
		expect(logoKind({ x: 0, y: 0, width: 200, height: 40 }, 8)).toBe('wordmark');
		expect(logoKind({ x: 0, y: 0, width: 40, height: 40 }, 0)).toBe('mark');
		expect(logoKind({ x: 0, y: 0, width: 40, height: 40 }, 3)).toBe('unknown');
	});

	it('leaves invisible text (the words over a scan) out of the colours', () => {
		const glyphs = [{ unicode: 'H', width: 600 }, { unicode: 'i', width: 300 }];
		const page = list([
			[OPS.setFillRGBColor, ['#000000']],
			[OPS.beginText, null],
			[OPS.setFont, ['f1', 12]],
			[OPS.setTextRenderingMode, [3]],
			[OPS.showText, [glyphs]],
			[OPS.setTextRenderingMode, [0]],
			[OPS.showText, [glyphs]],
			[OPS.endText, null]
		]);
		const { paints } = readGraphics(page, view, 1);
		expect(paints).toEqual([{ hex: '#000000', area: 2 * 12 * 12 * 0.5, kind: 'text', page: 1 }]);
	});
});
