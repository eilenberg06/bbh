import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Extract, SeenLogo } from '#lib/intake.ts';
import type { Extractor } from '../extract.ts';
import { checkedSvg } from '../../logo.ts';
import {
	artworkMask,
	background,
	colorWord,
	describeColors,
	dominantColors,
	shareLightOnWhite,
	snapTo,
	transparency,
	luminance,
	fromHex,
	withoutBlends,
	type Dominant
} from '../pixels/colors.ts';
import { FORMAT_NAMES, openPicture, renderSvg, sniff } from '../pixels/decode.ts';
import { logoLayout, type Layout } from '../pixels/layout.ts';
import { MAX_SVG_BYTES, cleanSvg, svgColors, svgSize, svgText, svgTitle, usesCurrentColor } from '../pixels/svg.ts';
import { uploaded } from './image.ts';

/**
 * An uploaded logo. An SVG is cleaned and checked by the rules every SVG here keeps to, then
 * stored as `logo.svg` in the source's folder (the copy everything else uses); its colours, size,
 * whether it is drawn for dark backgrounds, whether it sets live text, and whether it is a mark, a
 * wordmark or both are read from it. A raster logo (PNG, JPEG, WebP) is measured the same way,
 * with a note that a vector version is still needed.
 */

/** The checked copy's name in the source's folder. */
export const LOGO_FILE = 'logo.svg';

const LAYOUT_WORDS: Record<Layout, string> = { mark: 'a mark', wordmark: 'a wordmark', both: 'a mark with the name' };

/** What kind of logo it is: a mark with the name is a lockup. */
const kindOf = (layout: Layout | undefined, name: string, raster?: { width: number; height: number }): SeenLogo['kind'] => {
	// An SVG's size is in units of its own, so only a raster's pixels say it is icon-sized.
	if (/favicon/i.test(name) || (raster && Math.max(raster.width, raster.height) <= 64 && Math.abs(raster.width - raster.height) <= 2)) return 'favicon';
	if (!layout) return 'unknown';
	return layout === 'both' ? 'lockup' : layout;
};

/** Titles design tools write by themselves, which say nothing about the brand. */
const EDITOR_TITLE = /^(layer|group|logo|untitled|artboard|image|svg|icon|vector|asset|frame|zeichenfl|ebene|calque)\b/i;

const inColors = (colors: Dominant[]) => (colors.length ? `, in ${describeColors(colors, 4)}` : '');

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The colours a logo is in, without the specks antialiasing leaves (at least 1.5 % of the ink). */
const logoColors = (colors: Dominant[]) => colors.filter((color) => color.share >= 0.015);

export const extractor: Extractor = {
	kinds: ['logo'],
	async read(source, context): Promise<Extract> {
		const bytes = await uploaded(source, context);
		const kind = sniff(bytes);
		if ('problem' in kind) throw new Error(`${source.name} cannot be read as a logo: ${kind.problem}`);
		return kind.format === 'svg' ? readSvg(source.name, bytes, context.dir) : readRaster(source.name, source.file!.path, bytes);
	}
};

async function readSvg(name: string, bytes: Buffer, dir: string): Promise<Extract> {
	if (bytes.byteLength > MAX_SVG_BYTES)
		throw new Error(`${name} is ${(bytes.byteLength / 1e6).toFixed(1)} MB, too large for a logo (an SVG logo is usually under 100 KB). It probably holds a picture or a whole drawing; export just the logo.`);
	const { svg: cleaned, removed } = cleanSvg(new TextDecoder().decode(bytes), name);
	// `cleanSvg` says plainly what an upload holds that a logo must not; the strict check every kept
	// SVG goes through has the last word, and what it returns is what is stored and measured.
	let svg: string;
	try {
		svg = checkedSvg(cleaned, 'logo');
	} catch (e) {
		throw new Error(`${name} cannot be kept as a logo: ${e instanceof Error ? e.message.replace(/^The logo /, 'it ') : String(e)}. Export it again from the design tool as plain shapes.`);
	}
	await writeFile(path.join(dir, LOGO_FILE), svg);

	const size = svgSize(svg);
	const pixels = renderSvg(svg, 512);
	const mask = artworkMask(pixels);
	const text = svgText(svg);
	const layout = logoLayout(mask, pixels.width, pixels.height, text.words.length > 0);
	if (!layout) throw new Error(`${name} draws nothing visible: every shape in it is empty or see-through.`);

	const declared = svgColors(svg);
	const colors = logoColors(withoutBlends(snapTo(dominantColors(pixels, { max: 10, minShare: 0.005, same: 0.025 }), declared), { keep: declared }));
	const onDark = shareLightOnWhite(pixels) > 0.6;
	const notes: string[] = [];
	if (removed.length) notes.push(`Taken out of the SVG before it was stored: ${removed.join(', ')}. The cleaned copy is ${LOGO_FILE}.`);
	if (text.words.length)
		notes.push(
			`The logo sets "${text.words.join(' ').slice(0, 60)}" as live text${text.families.length ? ` in ${text.families[0]}` : ''}: wherever that font is missing it is drawn in another one. Convert the text to outlines (paths) in the design tool for a logo that looks the same everywhere.`
		);
	if (usesCurrentColor(svg)) notes.push('Parts of the logo use currentColor, which shows as black in a picture; give them a real colour.');
	if (declared.length > colors.length + 2) notes.push(`The SVG names ${plural(declared.length, 'colour')}; ${plural(colors.length, 'covers', 'cover')} a visible part of it.`);

	const title = svgTitle(svg);
	const named = (title && !EDITOR_TITLE.test(title) ? title : undefined) ?? (text.words.length === 1 && text.words[0].length <= 40 ? text.words[0] : undefined);
	return {
		summary: `A vector logo, ${LAYOUT_WORDS[layout]}, ${size.width} × ${size.height}${onDark ? ', drawn for dark backgrounds' : ''}${inColors(colors)}${text.words.length ? '; it sets its text as live text' : ''}.`,
		...(named ? { facts: { name: named } } : {}),
		colors: colors.map((color) => ({ hex: color.hex, share: color.share, where: 'logo' })),
		logos: [
			{
				file: LOGO_FILE,
				kind: kindOf(layout, name),
				format: 'svg',
				width: size.width,
				height: size.height,
				onDark,
				...(text.words.length ? { liveText: text.words } : {})
			}
		],
		notes
	};
}

async function readRaster(name: string, file: string, bytes: Buffer): Promise<Extract> {
	const picture = await openPicture(bytes, name, 512);
	const { pixels } = picture;
	const clear = transparency(pixels);
	// A logo exported on a plain ground: the ground is not one of its colours, and the ink is what differs from it.
	const ground = clear.clearEdges ? undefined : background(pixels);
	const mask = artworkMask(pixels, ground);
	const layout = logoLayout(mask, pixels.width, pixels.height);
	if (!layout) throw new Error(`${name} shows nothing but ${ground ? `a plain ${colorWord(ground.hex)} area` : 'see-through pixels'}: there is no logo to see.`);
	// Raster edges and JPEG noise spread a colour wider than an SVG renderer does, so shades are joined more generously.
	const measured = dominantColors(pixels, { max: 10, minShare: 0.005, include: (p) => mask[p] === 1, same: 0.1 });
	const colors = logoColors(withoutBlends(measured, { ground: ground?.hex }));
	const onDark = ground ? luminance(...fromHex(ground.hex)) < 0.18 : shareLightOnWhite(pixels, (p) => mask[p] === 1) > 0.6;

	const format = FORMAT_NAMES[picture.format];
	const notes = [
		`This is a raster logo (${format}, ${picture.width} × ${picture.height}). A vector version (SVG, or the original design file) is still needed: for print, for large sizes and for the logo pack.`
	];
	if (ground)
		notes.push(
			`It sits on a solid ${colorWord(ground.hex)} background (${ground.hex}) rather than a see-through one, so it shows as a ${colorWord(ground.hex)} box on any other colour.`
		);
	if (Math.max(picture.width, picture.height) < 256) notes.push(`At ${picture.width} × ${picture.height} it is too small to use anywhere but as a small icon.`);
	if (picture.animated) notes.push('This GIF is animated; only its first frame was measured.');

	const background_ = ground ? `on ${colorWord(ground.hex)}` : clear.clearEdges ? 'on a see-through background' : '';
	return {
		summary: `A raster logo (${format}), ${LAYOUT_WORDS[layout]}, ${picture.width} × ${picture.height}${background_ ? ` ${background_}` : ''}${onDark ? ', drawn for dark backgrounds' : ''}${inColors(colors)}.`,
		colors: colors.map((color) => ({ hex: color.hex, share: color.share, where: 'logo' })),
		logos: [{ file, kind: kindOf(layout, name, picture), format: 'raster', width: picture.width, height: picture.height, onDark }],
		notes
	};
}
