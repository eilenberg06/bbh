import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { Resvg } from '@resvg/resvg-js';
import type { Pixels } from './colors.ts';
import { drawableSvg } from './svg.ts';

/**
 * Opening a picture file for measuring: which format it really is (from its first bytes, not its
 * name), its size, and its pixels scaled down to a size that is quick to measure. Raster files are
 * decoded with `@napi-rs/canvas`, SVG is drawn with resvg on a see-through ground.
 */

export type Format = 'png' | 'jpeg' | 'webp' | 'gif' | 'avif' | 'bmp' | 'svg';

export const FORMAT_NAMES: Record<Format, string> = {
	png: 'PNG',
	jpeg: 'JPEG',
	webp: 'WebP',
	gif: 'GIF',
	avif: 'AVIF',
	bmp: 'BMP',
	svg: 'SVG'
};

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

/** The picture format of the bytes, or a plain explanation of what they are instead. */
export function sniff(bytes: Uint8Array): { format: Format } | { problem: string } {
	if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return { format: 'png' };
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { format: 'jpeg' };
	if (ascii(bytes, 0, 4) === 'GIF8') return { format: 'gif' };
	if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return { format: 'webp' };
	if (ascii(bytes, 0, 2) === 'BM') return { format: 'bmp' };
	if (ascii(bytes, 4, 8) === 'ftyp') {
		const brand = ascii(bytes, 8, 12);
		if (brand === 'avif' || brand === 'avis') return { format: 'avif' };
		if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(brand))
			return { problem: 'it is a HEIC photo (the iPhone format), which cannot be read here. Export or share it as JPEG or PNG and upload that.' };
		return { problem: 'it is a video or another container file, not a picture.' };
	}
	if (ascii(bytes, 0, 5) === '%PDF-') return { problem: 'it is a PDF. Upload it as a PDF source instead.' };
	const head = new TextDecoder().decode(bytes.subarray(0, 4096)).replace(/^﻿/, '').trimStart();
	if (/^(<\?xml|<!--|<!DOCTYPE svg|<svg[\s>])/i.test(head) && /<svg[\s>]/i.test(head)) return { format: 'svg' };
	if (/^(wOFF|wOF2|OTTO|true|ttcf)/.test(ascii(bytes, 0, 4)) || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0))
		return { problem: 'it is a font file. Upload it as a font source instead.' };
	return { problem: 'it is not a PNG, JPEG, WebP, GIF, AVIF or SVG picture, or the file is damaged.' };
}

/** An opened picture: its real size, its pixels at measuring size, and a way to write a smaller copy. */
export type Picture = {
	format: Format;
	width: number;
	height: number;
	/** The pixels at most `maxSide` on the longer side (an SVG is drawn at exactly that). */
	pixels: Pixels;
	/** True for a GIF with more than one frame; only the first is measured. */
	animated: boolean;
	/** A copy at most `side` on the longer side, as WebP (keeps transparency, small). */
	preview(side?: number): Promise<Buffer>;
};

const fit = (width: number, height: number, side: number) => {
	const scale = Math.min(1, side / Math.max(width, height));
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

function draw(image: Image, width: number, height: number) {
	const canvas = createCanvas(width, height);
	const context = canvas.getContext('2d');
	context.imageSmoothingQuality = 'high';
	context.drawImage(image, 0, 0, width, height);
	return { canvas, pixels: { width, height, data: context.getImageData(0, 0, width, height).data } as Pixels };
}

/** The number of frames in a GIF, counted by walking its blocks (stops at 2: more is "animated"). */
export function gifFrames(bytes: Uint8Array): number {
	let at = 13;
	if (bytes[10] & 0x80) at += 3 * 2 ** ((bytes[10] & 0x07) + 1);
	let frames = 0;
	const skipBlocks = () => {
		while (at < bytes.length && bytes[at] !== 0) at += bytes[at] + 1;
		at++;
	};
	while (at < bytes.length && frames < 2) {
		const block = bytes[at];
		if (block === 0x21) {
			at += 2;
			skipBlocks();
		} else if (block === 0x2c) {
			frames++;
			const packed = bytes[at + 9];
			at += 10;
			if (packed & 0x80) at += 3 * 2 ** ((packed & 0x07) + 1);
			at++; // the LZW code size
			skipBlocks();
		} else break;
	}
	return frames;
}

/**
 * The most pixels a picture may have to be opened: decoding needs four bytes a pixel at once, so a
 * 30,000 × 30,000 PNG of one flat colour (a few MB as a file) would need 3.6 GB. 64 million is a
 * 64-megapixel camera's photo, or 8,000 × 8,000.
 */
export const MAX_PIXELS = 64_000_000;

/**
 * The size a raster picture states in its header, read without decoding it, or `undefined` where
 * the header does not say (AVIF is left to the decoder; its files stay small in pixels in practice).
 */
export function statedSize(bytes: Uint8Array, format: Format): { width: number; height: number } | undefined {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const at = (offset: number, length: number) => offset + length <= bytes.length;
	if (format === 'png' && at(16, 8)) return { width: view.getUint32(16), height: view.getUint32(20) };
	if (format === 'gif' && at(6, 4)) return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
	if (format === 'bmp' && at(18, 8)) return { width: Math.abs(view.getInt32(18, true)), height: Math.abs(view.getInt32(22, true)) };
	if (format === 'webp' && at(12, 18)) {
		const chunk = ascii(bytes, 12, 16);
		if (chunk === 'VP8X' && at(24, 6))
			return { width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)), height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) };
		if (chunk === 'VP8L' && at(21, 4)) {
			const bits = view.getUint32(21, true);
			return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
		}
		if (chunk === 'VP8 ' && at(26, 4)) return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
		return undefined;
	}
	if (format === 'jpeg') {
		let offset = 2;
		while (at(offset, 9)) {
			if (bytes[offset] !== 0xff) return undefined;
			const marker = bytes[offset + 1];
			// Start-of-frame markers carry the size; 0xC4, 0xC8 and 0xCC are other tables.
			if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
				return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
			if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
				offset += 2;
				continue;
			}
			offset += 2 + view.getUint16(offset + 2);
		}
	}
	return undefined;
}

/** Draws an SVG on a see-through ground, the longer side `side` px. */
export function renderSvg(given: string, side: number): Pixels {
	const svg = drawableSvg(given);
	const probe = new Resvg(svg, { font: { loadSystemFonts: false } });
	const mode = probe.width >= probe.height ? ('width' as const) : ('height' as const);
	const rendered = new Resvg(svg, { fitTo: { mode, value: side } }).render();
	return { width: rendered.width, height: rendered.height, data: new Uint8Array(rendered.pixels) };
}

/**
 * Opens the bytes as a picture. `name` is for messages only. Throws with a message for the person
 * when the bytes are not a picture this server can read.
 */
export async function openPicture(bytes: Uint8Array, name: string, maxSide = 512): Promise<Picture> {
	const kind = sniff(bytes);
	if ('problem' in kind) throw new Error(`${name} cannot be read as a picture: ${kind.problem}`);
	const { format } = kind;
	if (format === 'svg') {
		const svg = drawableSvg(new TextDecoder().decode(bytes));
		let probe: Resvg;
		try {
			probe = new Resvg(svg, { font: { loadSystemFonts: false } });
		} catch {
			throw new Error(`${name} is not a valid SVG and cannot be drawn. Export it again from the design tool.`);
		}
		const pixels = renderSvg(svg, maxSide);
		return {
			format,
			width: Math.round(probe.width),
			height: Math.round(probe.height),
			pixels,
			animated: false,
			async preview(side = 640) {
				const rendered = new Resvg(svg, { fitTo: { mode: pixels.width >= pixels.height ? 'width' : 'height', value: side } }).render();
				const image = await loadImage(Buffer.from(rendered.asPng()));
				return draw(image, image.width, image.height).canvas.encode('webp', 82);
			}
		};
	}
	const stated = statedSize(bytes, format);
	if (stated && stated.width * stated.height > MAX_PIXELS)
		throw new Error(
			`${name} is ${stated.width.toLocaleString('en')} × ${stated.height.toLocaleString('en')} pixels, too many to open here (at most ${MAX_PIXELS / 1e6} million). Export a smaller copy, up to about 8,000 pixels on the longer side, and upload that.`
		);
	let image: Image;
	try {
		image = await loadImage(Buffer.from(bytes));
	} catch {
		throw new Error(`${name} looks like a ${FORMAT_NAMES[format]} file but cannot be opened: it is probably damaged or cut off. Export it again and upload the new file.`);
	}
	if (!image.width || !image.height) throw new Error(`${name} has no pixels (its size is 0 × 0).`);
	const small = fit(image.width, image.height, maxSide);
	return {
		format,
		width: image.width,
		height: image.height,
		pixels: draw(image, small.width, small.height).pixels,
		animated: format === 'gif' && gifFrames(bytes) > 1,
		async preview(side = 640) {
			const size = fit(image.width, image.height, side);
			return draw(image, size.width, size.height).canvas.encode('webp', 82);
		}
	};
}
