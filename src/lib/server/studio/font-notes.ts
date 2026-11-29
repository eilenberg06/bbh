/**
 * What the brand's material says about each typeface it shows, for the font status the pages draw
 * (`#lib/fonts-status.ts`): is a file of it kept, where from, and if not, what is known about why.
 * The browser cannot know any of this, so it travels with the studio's state. Reading only: the
 * disk is looked at, nothing is written. Also the two small things the look before adoption needs
 * to load a face whose file is still only in the capture's folder: whether a file there is a font
 * by its bytes, and the address the brand's people get it at.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Brand } from '#lib/brand-json.ts';
import type { FontNote, FontWhy } from '#lib/fonts-status.ts';
import type { Source } from '#lib/intake.ts';
import { cleanFamily } from '../adopt/fonts/read.ts';
import { familyKey, googleFamily } from '../adopt/fonts/google.ts';
import { perBrand } from '../brands/context.ts';
import { runDir } from '../capture/runs.ts';
import { SAFE_SEGMENT } from '../files.ts';
import { checkedFile } from '../intake/website/extract.ts';
import { sourcePath } from '../intake/sources.ts';

/** No font file is opened past this; an upload is refused above it too (`intake/extractors/font.ts`). */
const MAX_FONT_BYTES = 32 * 1024 * 1024;

const FONT_NAME = /\.(woff2?|ttf|otf)$/i;

const segmentsOf = (file: string) => {
	const parts = file.split('/');
	return parts.every((part) => SAFE_SEGMENT.test(part) && !part.includes('..')) ? parts : undefined;
};

/**
 * Whether the file is a font by its first bytes (the website reader's own rule, `checkedFile`),
 * named like one and no larger than a font may be. Reads eight bytes.
 */
export function isFontFile(file: string): boolean {
	try {
		if (!FONT_NAME.test(file)) return false;
		const info = fs.statSync(file);
		if (!info.isFile() || info.size > MAX_FONT_BYTES) return false;
		const head = Buffer.alloc(8);
		const handle = fs.openSync(file, 'r');
		try {
			fs.readSync(handle, head, 0, 8, 0);
		} finally {
			fs.closeSync(handle);
		}
		return checkedFile(head, 'font', path.basename(file)) !== undefined;
	} catch {
		return false;
	}
}

/** A file of a capture inside its folder, or `undefined` for a path that could leave it. */
export function captureFile(captureDir: string, file: string): string | undefined {
	const parts = segmentsOf(file);
	return parts ? path.join(captureDir, ...parts) : undefined;
}

/**
 * The address a capture's own file is served at to the brand's people (the capture board's file
 * route, which the public never reaches), without the brand's prefix like every stored address.
 */
export const captureFileUrl = (captureId: string, file: string) =>
	`/capture/api/${encodeURIComponent(captureId)}/files/${file.split('/').map(encodeURIComponent).join('/')}`;

/** The family as the font reading names it: cleaned, and in Google's spelling where Google has it. */
const named = (raw: string) => {
	const clean = cleanFamily(raw);
	return clean ? (googleFamily(clean)?.family ?? clean) : '';
};

const inSource = (sourceId: string, file: string): boolean => {
	const parts = segmentsOf(file);
	if (!parts) return false;
	try {
		return fs.statSync(sourcePath(sourceId, ...parts)).isFile();
	} catch {
		return false;
	}
};

function read(sources: Source[]): FontNote[] {
	const notes = new Map<string, FontNote>();
	const add = (note: FontNote) => {
		const key = familyKey(note.family);
		const before = notes.get(key);
		// A kept file settles it; of two reasons the first stays.
		if (!before || (note.kept && !before.kept)) notes.set(key, note);
	};
	const readSources = sources.filter((source) => source.status === 'read');

	// The website: the families of its capture, with the files the capture saved for each.
	const website = readSources.find((source) => source.kind === 'website' && source.captureId);
	let captured = false;
	if (website?.captureId) {
		try {
			const dir = runDir(website.captureId);
			const brand = JSON.parse(fs.readFileSync(path.join(dir, 'brand.json'), 'utf8')) as Brand;
			captured = true;
			for (const entry of brand.typography?.families ?? []) {
				const family = named(entry.value.family);
				if (!family) continue;
				const files = entry.value.files ?? [];
				if (!files.length) {
					add({ family, kept: false, from: 'website', why: 'no-file' });
					continue;
				}
				let why: FontWhy = 'gone';
				let kept = false;
				for (const { file } of files) {
					const inCapture = captureFile(dir, file);
					if (inSource(website.id, file) || (inCapture && isFontFile(inCapture))) {
						kept = true;
						break;
					}
					if (inCapture && fs.existsSync(inCapture)) why = 'not-a-font';
				}
				add(kept ? { family, kept: true, from: 'website' } : { family, kept: false, from: 'website', why });
			}
		} catch {
			// A capture whose brand.json is gone or damaged says nothing; the extracts below still do.
		}
	}

	// Everything else that was read: uploaded font files, and the faces a PDF names.
	for (const source of readSources) {
		if (captured && source.id === website?.id) continue;
		for (const font of source.extract?.fonts ?? []) {
			const family = named(font.family);
			if (!family) continue;
			const from = source.kind === 'website' ? 'website' : 'upload';
			if (font.file && inSource(source.id, font.file)) add({ family, kept: true, from });
			else add({ family, kept: false, from, why: font.file ? 'gone' : 'no-file' });
		}
	}
	return [...notes.values()];
}

/** The last notes of each brand with what they were read from: the disk is asked once per change of the material. */
const memo = perBrand(() => ({ key: '', value: [] as FontNote[] }));

/** The notes for the brand in whose context this runs; empty when nothing was read. Never throws. */
export function fontNotes(sources: Source[]): FontNote[] {
	try {
		if (!sources.some((source) => source.status === 'read')) return [];
		const hash = createHash('sha1');
		for (const source of sources) hash.update(JSON.stringify([source.id, source.status, source.captureId ?? '', source.extract?.fonts ?? null]));
		const key = hash.digest('hex');
		const kept = memo();
		if (kept.key !== key) {
			kept.key = key;
			kept.value = read(sources);
		}
		return kept.value;
	} catch {
		return [];
	}
}
