import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Extract, Source } from '#lib/intake.ts';
import type { Extractor, ReadContext } from '../extract.ts';
import { describeColors, dominantColors, tone, transparency } from '../pixels/colors.ts';
import { FORMAT_NAMES, openPicture } from '../pixels/decode.ts';

/**
 * An uploaded picture (a photo, a graphic, a screenshot): its size, its dominant colours with how
 * much of it each covers, whether it is light or dark, and a small preview copy in its folder for
 * pages to show (`preview.webp`). What the picture shows is for the imagery reading to say.
 */

/** The preview's file name in the source's folder. */
export const PREVIEW = 'preview.webp';

/** The uploaded file's bytes, read from the source's own folder. */
export async function uploaded(source: Source, context: ReadContext): Promise<Buffer> {
	if (!source.file) throw new Error(`${source.name} has no file to read.`);
	return readFile(path.join(context.dir, source.file.path));
}

/** A flat graphic has few colours covering nearly all of it; a photo spreads over many. */
const isGraphic = (shares: number[]) => shares.slice(0, 4).reduce((sum, share) => sum + share, 0) >= 0.85;

export const extractor: Extractor = {
	kinds: ['image'],
	async read(source, context): Promise<Extract> {
		const file = source.file!;
		const picture = await openPicture(await uploaded(source, context), source.name);
		const colors = dominantColors(picture.pixels, { max: 6, minShare: 0.02 });
		const light = tone(picture.pixels);
		const clear = transparency(picture.pixels);
		const notes: string[] = [];

		let preview = false;
		try {
			await writeFile(path.join(context.dir, PREVIEW), await picture.preview());
			preview = true;
		} catch {
			notes.push('No small preview could be made; pages show the picture itself.');
		}
		if (picture.animated) notes.push('This GIF is animated; only its first frame was measured.');
		if (Math.max(picture.width, picture.height) < 400)
			notes.push(`At ${picture.width} × ${picture.height} it is small: fine as a reference, too small to use on a page or in print.`);
		if (!colors.length) notes.push('The picture is fully see-through, so it has no colours to measure.');

		const what = isGraphic(colors.map((color) => color.share)) ? 'graphic' : 'photo';
		const cutOut = clear.clearEdges ? ', cut out on a see-through background' : '';
		const shade = light.tone === 'medium' ? 'mid-tone' : light.tone;
		return {
			summary: `A ${shade} ${what}${cutOut}, ${picture.width} × ${picture.height} (${FORMAT_NAMES[picture.format]})${colors.length ? `, mostly ${describeColors(colors)}` : ''}.`,
			colors: colors.map((color) => ({ hex: color.hex, share: color.share, where: `${what} (${source.name})` })),
			images: [
				{ file: file.path, width: picture.width, height: picture.height, where: `uploaded ${what}, ${shade}`, ...(preview ? { preview: PREVIEW } : {}) }
			],
			notes
		};
	}
};
