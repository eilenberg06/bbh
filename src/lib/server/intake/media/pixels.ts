import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Pixels } from './colors.ts';

/**
 * Decodes a picture (a profile's avatar, a post, a frame taken by ffmpeg) into its size and a small
 * copy of its pixels, enough to find its colours. Kept small on purpose; the image reader's
 * `intake/pixels/` does the same for uploaded images and the two could be joined.
 */

/** The longest side of the small copy, in pixels. */
const SAMPLE_SIDE = 64;

export type Decoded = { width: number; height: number; sample: Pixels };

/** The picture's size and a small copy of its pixels, or `undefined` if it cannot be decoded. */
export async function decode(bytes: Buffer): Promise<Decoded | undefined> {
	try {
		const image = await loadImage(bytes);
		const { width, height } = image;
		if (!width || !height) return undefined;
		const scale = Math.min(1, SAMPLE_SIDE / Math.max(width, height));
		const w = Math.max(1, Math.round(width * scale));
		const h = Math.max(1, Math.round(height * scale));
		const canvas = createCanvas(w, h);
		const context = canvas.getContext('2d');
		context.drawImage(image, 0, 0, w, h);
		return { width, height, sample: { data: context.getImageData(0, 0, w, h).data, width: w, height: h } };
	} catch {
		return undefined;
	}
}

/** The file ending a picture's bytes call for, from its first bytes; `undefined` if it is no picture we keep. */
export function pictureType(bytes: Buffer): 'png' | 'jpg' | 'gif' | 'webp' | 'avif' | undefined {
	if (bytes.length < 12) return undefined;
	if (bytes.readUInt32BE(0) === 0x89504e47) return 'png';
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
	if (bytes.toString('latin1', 0, 3) === 'GIF') return 'gif';
	if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp';
	if (bytes.toString('latin1', 4, 8) === 'ftyp' && /^avi[fs]$/.test(bytes.toString('latin1', 8, 12))) return 'avif';
	return undefined;
}
