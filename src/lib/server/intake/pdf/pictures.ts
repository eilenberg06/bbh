import { createCanvas, ImageData, type Canvas } from '@napi-rs/canvas';
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Box } from './graphics.ts';

/**
 * Pictures out of a PDF, with `@napi-rs/canvas`: a page drawn as a picture, a part of a page cut
 * out (a logo), and a picture the PDF carries turned back into pixels and a file.
 */

/** A picture as pdf.js decodes it in Node: raw pixels, 1 bit grey, RGB or RGBA. */
type Decoded = { width: number; height: number; kind?: number; data?: Uint8Array | Uint8ClampedArray };

/**
 * The RGBA pixels of a decoded picture, scaled down (averaging blocks of pixels) so its longer
 * side is at most `max`, or `undefined` if pdf.js gave something else (a bitmap, nothing). Scaling
 * here, on the raw data, means a large photo never needs a full-size copy.
 */
export function pixelsOf(image: unknown, max = Infinity): { width: number; height: number; rgba: Uint8ClampedArray } | undefined {
	const { width, height, kind, data } = (image ?? {}) as Decoded;
	if (!data || !width || !height || width * height > 100_000_000) return undefined;
	const row = (width + 7) >> 3;
	let read: (x: number, y: number, out: number[]) => void;
	if (kind === 3 && data.length >= width * height * 4)
		read = (x, y, out) => {
			const at = (y * width + x) * 4;
			out[0] += data[at];
			out[1] += data[at + 1];
			out[2] += data[at + 2];
			out[3] += data[at + 3];
		};
	else if (kind === 2 && data.length >= width * height * 3)
		read = (x, y, out) => {
			const at = (y * width + x) * 3;
			out[0] += data[at];
			out[1] += data[at + 1];
			out[2] += data[at + 2];
			out[3] += 255;
		};
	else if (kind === 1 && data.length >= row * height)
		// One bit per pixel, rows padded to whole bytes; a set bit is white.
		read = (x, y, out) => {
			const value = data[y * row + (x >> 3)] & (128 >> (x & 7)) ? 255 : 0;
			out[0] += value;
			out[1] += value;
			out[2] += value;
			out[3] += 255;
		};
	else return undefined;
	const scale = Math.min(1, max / Math.max(width, height));
	const outWidth = Math.max(1, Math.round(width * scale));
	const outHeight = Math.max(1, Math.round(height * scale));
	const rgba = new Uint8ClampedArray(outWidth * outHeight * 4);
	const sum = [0, 0, 0, 0];
	for (let y = 0; y < outHeight; y++) {
		const y0 = Math.floor((y * height) / outHeight);
		const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / outHeight));
		for (let x = 0; x < outWidth; x++) {
			const x0 = Math.floor((x * width) / outWidth);
			const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / outWidth));
			sum[0] = sum[1] = sum[2] = sum[3] = 0;
			for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) read(sx, sy, sum);
			const count = (y1 - y0) * (x1 - x0);
			const at = (y * outWidth + x) * 4;
			rgba[at] = sum[0] / count;
			rgba[at + 1] = sum[1] / count;
			rgba[at + 2] = sum[2] / count;
			rgba[at + 3] = sum[3] / count;
		}
	}
	return { width: outWidth, height: outHeight, rgba };
}

/** A picture's pixels on a canvas, scaled down so its longer side is at most `max`. */
export function canvasOf(pixels: { width: number; height: number; rgba: Uint8ClampedArray }, max = 2000): Canvas {
	const full = createCanvas(pixels.width, pixels.height);
	full.getContext('2d').putImageData(new ImageData(pixels.rgba, pixels.width, pixels.height), 0, 0);
	const scale = Math.min(1, max / Math.max(pixels.width, pixels.height));
	if (scale === 1) return full;
	const small = createCanvas(Math.max(1, Math.round(pixels.width * scale)), Math.max(1, Math.round(pixels.height * scale)));
	small.getContext('2d').drawImage(full, 0, 0, small.width, small.height);
	return small;
}

/** True if any pixel is less than opaque: such a picture is kept as PNG. */
export function hasTransparency(rgba: Uint8ClampedArray): boolean {
	for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 250) return true;
	return false;
}

/** Draws a page `width` pixels wide (or less, for a page that is very tall). */
export async function renderPage(page: PDFPageProxy, width: number): Promise<{ canvas: Canvas; scale: number }> {
	const base = page.getViewport({ scale: 1 });
	const scale = Math.min(width / base.width, 4000 / base.height);
	const viewport = page.getViewport({ scale });
	const canvas = createCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
	const context = canvas.getContext('2d');
	// A PDF page is paper: white wherever nothing is painted.
	context.fillStyle = '#ffffff';
	context.fillRect(0, 0, canvas.width, canvas.height);
	// pdf.js's types name the DOM canvas; the Node canvas it is given here does the same work.
	await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context as unknown as CanvasRenderingContext2D, viewport }).promise;
	return { canvas, scale };
}

/** Cuts a box (in page points) out of a drawn page, with a margin of `pad` points around it. */
export function cut(page: { canvas: Canvas; scale: number }, box: Box, pad: number): Canvas {
	const x = Math.max(0, Math.floor((box.x - pad) * page.scale));
	const y = Math.max(0, Math.floor((box.y - pad) * page.scale));
	const width = Math.min(page.canvas.width - x, Math.ceil((box.width + pad * 2) * page.scale));
	const height = Math.min(page.canvas.height - y, Math.ceil((box.height + pad * 2) * page.scale));
	const canvas = createCanvas(Math.max(1, width), Math.max(1, height));
	canvas.getContext('2d').drawImage(page.canvas, x, y, width, height, 0, 0, canvas.width, canvas.height);
	return canvas;
}

/** The pixels of a canvas. */
export const rgbaOf = (canvas: Canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;

/** Relative luminance (WCAG) of an sRGB colour given as 0 to 255. */
export function luminance(r: number, g: number, b: number): number {
	const channel = (value: number) => {
		const v = value / 255;
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** The average luminance of a canvas's outermost pixels: what the artwork sits on. */
export function edgeLuminance(canvas: Canvas): number {
	const data = rgbaOf(canvas);
	const { width, height } = canvas;
	let sum = 0;
	let count = 0;
	const add = (x: number, y: number) => {
		const at = (y * width + x) * 4;
		if (data[at + 3] < 128) return;
		sum += luminance(data[at], data[at + 1], data[at + 2]);
		count++;
	};
	for (let x = 0; x < width; x++) {
		add(x, 0);
		add(x, height - 1);
	}
	for (let y = 0; y < height; y++) {
		add(0, y);
		add(width - 1, y);
	}
	return count ? sum / count : 1;
}
