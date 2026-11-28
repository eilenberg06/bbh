import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Extract } from '#lib/intake.ts';
import type { Extractor } from '../extract.ts';
import { clock, POSTER, readFilm } from '../media/video.ts';

/**
 * An uploaded film (a brand film, an advert, a reel): its length and size, a poster frame and the
 * colours of its frames. The film stays as uploaded in the source's folder; the poster frame is
 * written beside it. What the film shows is not described in words: there is no model call here.
 */

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const extractor: Extractor = {
	kinds: ['video'],
	async read(source, context) {
		if (!source.file) throw new Error('This video source has no file.');
		// A reading again must not show the poster of an earlier one if this one finds none.
		await rm(path.join(context.dir, POSTER), { force: true });
		const film = await readFilm(path.join(context.dir, source.file.path), source.file.name, source.file.type, context.dir);

		const size = film.width && film.height ? `${film.width} x ${film.height}` : undefined;
		const described = [film.seconds ? `${clock(film.seconds)} long` : undefined, size, film.codec].filter(Boolean).join(', ');
		const found = [film.poster ? 'a poster frame' : undefined, film.colors.length ? plural(film.colors.length, 'colour') : undefined].filter(Boolean);
		const extract: Extract = {
			summary: `A film${described ? ` (${described})` : ''}${found.length ? ` with ${found.join(' and ')}` : ''}${
				film.frames > 1 ? `, from ${film.frames} frames` : ''
			}.`,
			videos: [{ file: source.file.path, poster: film.poster?.file, seconds: film.seconds, width: film.width, height: film.height }],
			notes: film.notes
		};
		if (film.poster)
			extract.images = [{ file: film.poster.file, width: film.poster.width, height: film.poster.height, where: `poster frame of the film, at ${clock(film.poster.at)}` }];
		if (film.colors.length) extract.colors = film.colors;
		if (film.decodedBy === 'ffmpeg') extract.notes.push('The browser could not decode this film; its frames were taken with ffmpeg instead.');
		return extract;
	}
};
