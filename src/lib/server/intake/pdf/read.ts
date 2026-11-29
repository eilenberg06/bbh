import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Extract, SeenImage, SeenLogo } from '#lib/intake.ts';
import { colorList, pixelColors, printedColors, type Paint } from './colors.ts';
import { openPdf } from './document.ts';
import { fontsNamed, fontsUsed, mergeFonts, type FontUse } from './fonts.ts';
import { readGraphics, type Box, type Matrix, type Placement } from './graphics.ts';
import { logoCandidates, logoKind, logoSvg, type PageGroups } from './logos.ts';
import { canvasOf, cut, edgeLuminance, hasTransparency, luminance, pixelsOf, renderPage } from './pictures.ts';
import { copyOf, documentText, linesOf, paragraphsOf, type Line, type Run } from './text.ts';

/**
 * Reading a PDF (brand guidelines, a deck, a leaflet) into an `Extract`: its text page by page,
 * the typefaces it sets and names, its colours (painted, weighted by area, and printed with their
 * names), the first pages as pictures, the pictures it carries, and the logos it draws. Everything
 * it writes goes into one folder inside the source's folder, cleared on every reading.
 */

/** Pages whose text is read. */
const TEXT_PAGES = 300;
/** Pages whose drawing is read for colours, pictures and logos. */
const GRAPHIC_PAGES = 60;
/** Pages drawn as pictures. */
const DRAWN_PAGES = 20;
/** Width of a drawn page, in pixels. */
const PAGE_WIDTH = 1000;
/** Characters of text kept per page. */
const PER_PAGE = 4000;
/** Pictures kept, and the least size (pixels in the file, points on the page) for one to count. */
const MAX_PICTURES = 24;
const MIN_PIXELS = 120;
const MIN_POINTS = 48;
/** Pictures held while reading, and how many pixels across each is kept at. */
const MAX_HELD = 36;
const KEEP = 1200;
/** Under this many letters in the whole document, it has no text worth the name. */
const NO_TEXT = 20;

export type PdfExtract = Extract & {
	/**
	 * The first pages drawn as pictures. Not yet a field of `Extract`; kept beside it so a page
	 * that lists a source's pages can show them once the field is there.
	 */
	pages: SeenImage[];
};

type Picture = {
	key: string;
	/** The pixels, scaled down to at most `KEEP` across. */
	pixels: { width: number; height: number; rgba: Uint8ClampedArray };
	/** The size it has in the PDF. */
	size: { width: number; height: number };
	/** Where it is painted: page and box, every time. */
	uses: { page: number; box: Box; pageArea: number; pageWidth: number; pageHeight: number }[];
};

const pad2 = (value: number) => String(value).padStart(2, '0');

/** The folder inside the source's folder that a reading writes to (never the uploaded file's own name). */
export const readFolder = (upload?: string) => (upload === 'read' ? 'read-pdf' : 'read');

/**
 * Waits for a picture pdf.js is still decoding, at most a few seconds. A picture used on several
 * pages is kept once for the document (its id starts with "g_"), the others per page.
 */
function objectOf(page: PDFPageProxy, id: string): Promise<unknown> {
	const objects = id.startsWith('g_') ? page.commonObjs : page.objs;
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve(undefined), 5000);
		try {
			objects.get(id, (value: unknown) => {
				clearTimeout(timer);
				resolve(value);
			});
		} catch {
			clearTimeout(timer);
			resolve(undefined);
		}
	});
}

/** A key that is the same for the same picture painted on several pages. */
function pictureKey(object: unknown, pixels: { width: number; height: number; rgba: Uint8ClampedArray }): string {
	const ref = (object as { ref?: unknown })?.ref;
	if (typeof ref === 'string' && ref) return `ref:${ref}`;
	const hash = createHash('sha1');
	hash.update(`${pixels.width}x${pixels.height}`);
	hash.update(pixels.rgba.subarray(0, Math.min(pixels.rgba.length, 65536)));
	return `px:${hash.digest('hex')}`;
}

/** The fonts the text of a page is set in, from the names pdf.js loaded. */
function postscriptName(page: PDFPageProxy, id: string): { name?: string; monospace?: boolean } {
	try {
		if (!page.commonObjs.has(id)) return {};
		const font = page.commonObjs.get(id) as { name?: string; isMonospace?: boolean } | undefined;
		return { name: font?.name || undefined, monospace: font?.isMonospace };
	} catch {
		return {};
	}
}

/** Reads one page: its lines, the fonts its letters are set in, what it paints and the pictures it carries. */
async function readPage(doc: PDFDocumentProxy, number: number, pictures: Map<string, Picture>, dropped: Set<string>, paints: Paint[], groups: PageGroups[], fonts: FontUse[]) {
	const page = await doc.getPage(number);
	try {
		const view = page.getViewport({ scale: 1 });
		const transform = view.transform as Matrix;
		const drawn = number <= GRAPHIC_PAGES;
		// The drawing is read first: it is what makes pdf.js load the fonts the text names.
		const graphics = drawn ? readGraphics(await page.getOperatorList(), transform, number) : undefined;
		const content = await page.getTextContent();
		const runs: Run[] = [];
		for (const item of content.items) {
			if (!('str' in item)) continue;
			const [a, b, c, d, e, f] = item.transform as number[];
			const x = transform[0] * e + transform[2] * f + transform[4];
			const y = transform[1] * e + transform[3] * f + transform[5];
			const size = Math.hypot(c, d) || Math.hypot(a, b);
			runs.push({ text: item.str, font: item.fontName, size, x, y, width: item.width, eol: item.hasEOL });
			const letters = item.str.replace(/\s/g, '').length;
			if (drawn && letters) {
				const { name, monospace } = postscriptName(page, item.fontName);
				if (name) fonts.push({ postscript: name, size, letters, monospace });
			}
		}
		if (graphics) {
			paints.push(...graphics.paints);
			groups.push({ page: number, width: view.width, height: view.height, groups: graphics.groups });
			await collectPictures(page, number, graphics.placements, view.width, view.height, pictures, dropped, paints);
		}
		return linesOf(runs, number);
	} finally {
		page.cleanup();
	}
}

/** Decodes the pictures a page paints: their colours count towards the page's, and they are kept to be written out. */
async function collectPictures(page: PDFPageProxy, number: number, placements: Placement[], width: number, height: number, pictures: Map<string, Picture>, dropped: Set<string>, paints: Paint[]) {
	const decoded = new Map<string, Pick<Picture, 'key' | 'pixels' | 'size'> | null>();
	for (const placement of placements) {
		if (placement.area < 1) continue;
		let found = placement.id ? decoded.get(placement.id) : undefined;
		if (found === undefined) {
			const object = placement.id ? await objectOf(page, placement.id) : placement.inline;
			// Kept at most `KEEP` pixels across, so a deck of photos does not fill the memory.
			const pixels = pixelsOf(object, KEEP);
			const size = object as { width?: number; height?: number } | undefined;
			found = pixels ? { key: pictureKey(object, pixels), pixels, size: { width: size?.width ?? pixels.width, height: size?.height ?? pixels.height } } : null;
			if (placement.id) decoded.set(placement.id, found);
		}
		if (!found) continue;
		const { key, pixels, size } = found;
		// Colours: about 20,000 pixels sampled, each standing for its part of the painted area.
		const step = Math.max(1, Math.floor((pixels.width * pixels.height) / 20_000));
		const buckets = pixelColors(pixels.rgba, step);
		const counted = [...buckets.values()].reduce((sum, count) => sum + count, 0);
		if (counted) for (const [hex, count] of buckets) paints.push({ hex, area: (placement.area * count) / counted, kind: 'pictures', page: number });
		let picture = pictures.get(key);
		if (!picture) {
			// Only so many pictures are held at once.
			if (pictures.size >= MAX_HELD) {
				dropped.add(key);
				continue;
			}
			picture = { key, pixels, uses: [], size };
		}
		picture.uses.push({ page: number, box: placement.box, pageArea: width * height, pageWidth: width, pageHeight: height });
		pictures.set(key, picture);
	}
}

const pagesOf = (numbers: number[]) => {
	const list = [...new Set(numbers)].sort((a, b) => a - b);
	return list.length === 1 ? `page ${list[0]}` : `pages ${list.slice(0, 6).join(', ')}${list.length > 6 ? ' and more' : ''}`;
};

/** A picture that sits in the same small place on several pages is a logo, not a picture. */
const isRasterLogo = (picture: Picture) =>
	new Set(picture.uses.map((use) => use.page)).size >= 2 &&
	picture.uses.every((use) => use.box.width <= use.pageWidth * 0.4 && use.box.height <= use.pageHeight * 0.25);

const isUseful = (picture: Picture) =>
	picture.size.width >= MIN_PIXELS &&
	picture.size.height >= MIN_PIXELS &&
	picture.uses.some((use) => use.box.width >= MIN_POINTS && use.box.height >= MIN_POINTS);

/**
 * Reads a PDF. `sourceDir` is the source's folder; `upload` the stored name of the uploaded file,
 * so the reading's own folder never takes its place; `maxText` the most characters of text kept.
 */
export async function readPdf(bytes: Uint8Array, sourceDir: string, { upload, maxText }: { upload?: string; maxText: number }): Promise<PdfExtract> {
	const doc = await openPdf(bytes);
	const folder = readFolder(upload);
	const out = path.join(sourceDir, folder);
	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	const file = (name: string) => `${folder}/${name}`;
	try {
		const total = doc.numPages;
		if (!total) throw new Error('This PDF has no pages.');
		const notes: string[] = [];
		const pictures = new Map<string, Picture>();
		const dropped = new Set<string>();
		const paints: Paint[] = [];
		const groups: PageGroups[] = [];
		const fontUses: FontUse[] = [];
		const pageLines: Line[][] = [];
		const failed: number[] = [];
		const read = Math.min(total, TEXT_PAGES);
		for (let number = 1; number <= read; number++) {
			try {
				pageLines.push(await readPage(doc, number, pictures, dropped, paints, groups, fontUses));
			} catch {
				pageLines.push([]);
				failed.push(number);
			}
		}
		if (failed.length === read) throw new Error('None of the pages of this PDF could be read; it may be damaged.');
		if (failed.length) notes.push(`${failed.length === 1 ? 'Page' : 'Pages'} ${failed.join(', ')} could not be read and ${failed.length === 1 ? 'was' : 'were'} skipped.`);
		if (total > TEXT_PAGES) notes.push(`Only the first ${TEXT_PAGES} of ${total} pages were read.`);
		if (Math.min(total, TEXT_PAGES) > GRAPHIC_PAGES) notes.push(`Colours, typefaces, pictures and logos come from the first ${GRAPHIC_PAGES} pages.`);

		// The first pages as pictures.
		const pages: SeenImage[] = [];
		for (let number = 1; number <= Math.min(total, DRAWN_PAGES); number++) {
			if (failed.includes(number)) continue;
			try {
				const page = await doc.getPage(number);
				try {
					const { canvas } = await renderPage(page, PAGE_WIDTH);
					const name = `page-${pad2(number)}.png`;
					await writeFile(path.join(out, name), await canvas.encode('png'));
					pages.push({ file: file(name), width: canvas.width, height: canvas.height, where: `page ${number}`, alt: `Page ${number} of the PDF` });
				} finally {
					page.cleanup();
				}
			} catch {
				// A page that cannot be drawn still has its text; it only lacks the picture.
			}
		}
		if (total > DRAWN_PAGES) notes.push(`Only the first ${DRAWN_PAGES} pages were drawn as pictures.`);

		// Logos: drawn ones (cut out as SVG, or as a picture where they hold letters), then repeated pictures.
		const logos: SeenLogo[] = [];
		for (const candidate of logoCandidates(groups)) {
			const index = logos.length + 1;
			const { group, box } = candidate;
			if (group.letters === 0 && group.shapes?.length) {
				const name = `logo-${index}.svg`;
				await writeFile(path.join(out, name), logoSvg(group.shapes, box));
				const fills = group.shapes.flatMap((shape) => [shape.fill, shape.stroke]).filter((hex): hex is string => Boolean(hex));
				const light = fills.every((hex) => luminance(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)) > 0.6);
				logos.push({ file: file(name), kind: logoKind(box, 0), format: 'svg', width: Math.round(box.width), height: Math.round(box.height), ...(light ? { onDark: true } : {}) });
			} else {
				try {
					const page = await doc.getPage(candidate.page);
					try {
						const view = page.getViewport({ scale: 1 });
						// About 800 pixels across the logo.
						const drawn = await renderPage(page, Math.min(view.width * 8, Math.max(PAGE_WIDTH, (800 / Math.max(box.width, 1)) * view.width)));
						const canvas = cut(drawn, box, Math.max(box.width, box.height) * 0.04);
						const name = `logo-${index}.png`;
						await writeFile(path.join(out, name), await canvas.encode('png'));
						logos.push({ file: file(name), kind: logoKind(box, group.letters), format: 'raster', width: canvas.width, height: canvas.height, ...(edgeLuminance(canvas) < 0.3 ? { onDark: true } : {}) });
					} finally {
						page.cleanup();
					}
				} catch {
					// No picture of it: the logo is skipped, the rest of the reading stands.
				}
			}
		}
		for (const picture of [...pictures.values()].filter(isRasterLogo).slice(0, Math.max(0, 4 - logos.length))) {
			const name = `logo-${logos.length + 1}.png`;
			const canvas = canvasOf(picture.pixels, 1200);
			await writeFile(path.join(out, name), await canvas.encode('png'));
			logos.push({ file: file(name), kind: logoKind(picture.uses[0].box, 0), format: 'raster', width: canvas.width, height: canvas.height, ...(edgeLuminance(canvas) < 0.3 && !hasTransparency(picture.pixels.rgba) ? { onDark: true } : {}) });
		}
		if (!logos.length) notes.push('No logo was recognised in the PDF; add the logo as a file of its own.');
		else if (logos.some((logo) => logo.format === 'raster'))
			notes.push('A logo was found only as a picture (or with live letters in it); upload the logo as an SVG file for a vector version.');

		// Pictures of useful size, biggest first.
		const useful = [...pictures.values()].filter((picture) => !isRasterLogo(picture) && isUseful(picture));
		useful.sort((a, b) => b.size.width * b.size.height - a.size.width * a.size.height);
		const images: SeenImage[] = [];
		for (const [index, picture] of useful.slice(0, MAX_PICTURES).entries()) {
			const canvas = canvasOf(picture.pixels);
			const png = hasTransparency(picture.pixels.rgba);
			const name = `image-${pad2(index + 1)}.${png ? 'png' : 'jpg'}`;
			await writeFile(path.join(out, name), png ? await canvas.encode('png') : await canvas.encode('jpeg', 85));
			const whole = picture.uses.some((use) => use.box.width * use.box.height >= use.pageArea * 0.85);
			images.push({ file: file(name), width: canvas.width, height: canvas.height, where: `${pagesOf(picture.uses.map((use) => use.page))}${whole ? ', filling the page' : ''}` });
		}
		if (images.length && (useful.length > MAX_PICTURES || dropped.size))
			notes.push(`The PDF has more pictures than are kept: only ${Math.min(useful.length, MAX_PICTURES)} of them are listed, though all count towards the colours.`);

		// Words.
		const lines = pageLines.flat();
		const letters = lines.reduce((sum, line) => sum + line.text.replace(/\s/g, '').length, 0);
		const words = lines.reduce((sum, line) => sum + line.text.split(/\s+/).filter((word) => /\w/.test(word)).length, 0);
		const { text, cut: textCut } = documentText(pageLines, PER_PAGE, maxText);
		const withoutText = pageLines.flatMap((list, index) => (list.length || failed.includes(index + 1) ? [] : [index + 1]));
		if (letters < NO_TEXT)
			notes.push(
				`${letters ? `This PDF has almost no text in it (${words} word${words === 1 ? '' : 's'}). If its pages show more words than that, it is probably scanned or exported as pictures, so they could not be read.` : 'This PDF has no text in it: it is probably scanned or exported as pictures, so its words could not be read.'} Upload the original PDF, or paste its text as a text source.${pictures.size ? ' Its colours were taken from its pictures.' : ''}`
			);
		else if (withoutText.length) notes.push(`${withoutText.length === 1 ? 'Page' : 'Pages'} ${pagesOf(withoutText).replace(/^pages? /, '')} ${withoutText.length === 1 ? 'has' : 'have'} no text (perhaps a picture of text).`);
		if (textCut) notes.push(`The text is long: only part of each page, ${maxText} characters at most, is kept.`);

		// Typefaces and colours.
		const fonts = mergeFonts(fontsUsed(fontUses), fontsNamed(paragraphsOf(lines).map((line) => line.text).join('\n')));
		if (letters >= NO_TEXT && !fontUses.length) notes.push('The PDF does not name the fonts its text is set in.');
		const colors = colorList(paints, printedColors(lines));
		const copy = letters >= NO_TEXT ? copyOf(lines) : undefined;

		const named = colors.filter((color) => color.name).length;
		const parts = [
			letters >= NO_TEXT ? `${words.toLocaleString('en')} words` : letters ? `almost no text (${words} word${words === 1 ? '' : 's'}, perhaps scanned)` : 'no text (probably scanned)',
			colors.length ? `${colors.length} colour${colors.length === 1 ? '' : 's'}${named ? ` (${named} named)` : ''}` : '',
			fonts.length ? `${fonts.length === 1 ? 'typeface' : `${fonts.length} typefaces`} ${fonts.slice(0, 3).map((font) => font.family).join(', ')}` : '',
			logos.length ? `${logos.length} likely logo${logos.length === 1 ? '' : 's'}` : '',
			images.length ? `${images.length} picture${images.length === 1 ? '' : 's'}` : ''
		].filter(Boolean);
		return {
			summary: `${total}-page PDF: ${parts.join(', ')}.`,
			...(text ? { text } : {}),
			...(colors.length ? { colors } : {}),
			...(fonts.length ? { fonts } : {}),
			...(logos.length ? { logos } : {}),
			...(images.length ? { images } : {}),
			...(copy && (copy.headlines.length || copy.body.length) ? { copy } : {}),
			notes,
			pages
		};
	} finally {
		await doc.loadingTask.destroy().catch(() => {});
	}
}

