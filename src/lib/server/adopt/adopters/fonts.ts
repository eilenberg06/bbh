import fs from 'node:fs';
import path from 'node:path';
import { SAFE_SEGMENT } from '../../files.ts';
import { sourcePath } from '../../intake/sources.ts';
import { isFontFile } from '../../studio/font-notes.ts';
import { readFonts, type FontFiles } from '../fonts/read.ts';
import type { Adopter } from '../index.ts';

/**
 * The brand's own typefaces as the font decision: the reading is in `fonts/read.ts`. This file
 * gives it the disk. A face that is not on Google Fonts loads from files kept in a source's
 * folder; the website reader already copies the capture's font files there, and for a source read
 * before it did (or a file it could not copy), the file is copied here from the capture, under the
 * same path, so a later reading of the website replaces it with the same file at the same address.
 */

const segments = (file: string) => {
	const parts = file.split('/');
	return parts.every((part) => SAFE_SEGMENT.test(part) && !part.includes('..')) ? parts : undefined;
};

const disk: FontFiles = {
	has(sourceId, file) {
		const parts = segments(file);
		if (!parts) return false;
		try {
			return fs.statSync(sourcePath(sourceId, ...parts)).isFile();
		} catch {
			return false;
		}
	},
	copyFromCapture(captureDir, file, sourceId) {
		const parts = segments(file);
		if (!parts) return false;
		try {
			const from = path.join(captureDir, ...parts);
			// Only what is a font by its bytes: a capture can be led to save anything under a font's name.
			if (!isFontFile(from)) return false;
			const to = sourcePath(sourceId, ...parts);
			fs.mkdirSync(path.dirname(to), { recursive: true });
			fs.copyFileSync(from, to);
			return true;
		} catch {
			return false;
		}
	}
};

export const adopter: Adopter = { area: 'fonts', read: async (evidence) => readFonts(evidence, disk) };
