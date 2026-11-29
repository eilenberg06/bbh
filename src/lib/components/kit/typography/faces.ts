import type { FontFace, FontSystem } from '#lib/brand.ts';
import type { Role } from './scale.ts';

/**
 * The faces of a font system as the Typography page shows them: each distinct family once, with
 * the roles it plays, where it loads from, and the snippets a developer copies to load it.
 */

export type Face = {
	face: FontFace;
	/** The roles this family plays: one family may set headings and text. */
	roles: Role[];
	/** The CSS variables of the theme that carry it. */
	vars: string[];
};

const ROLE_VAR: Record<Role, string> = { heading: '--font-heading', body: '--font-sans', mono: '--font-mono' };
export const ROLE_NAMES: Record<Role, string> = { heading: 'Headings', body: 'Text', mono: 'Code' };

/** Each family once, in the order heading, body, mono. */
export function facesOf(fonts: FontSystem): Face[] {
	const faces: Face[] = [];
	for (const role of ['heading', 'body', 'mono'] as const) {
		const face = fonts[role];
		const known = faces.find((entry) => entry.face.family === face.family);
		if (known) {
			known.roles.push(role);
			known.vars.push(ROLE_VAR[role]);
			// The same family may be listed with different weights per role: show all of them.
			known.face = { ...known.face, weights: [...new Set([...known.face.weights, ...face.weights])].sort((a, b) => a - b) };
		} else faces.push({ face, roles: [role], vars: [ROLE_VAR[role]] });
	}
	return faces;
}

const WEIGHT_NAMES: Record<number, string> = {
	100: 'Thin',
	200: 'Extra Light',
	300: 'Light',
	400: 'Regular',
	500: 'Medium',
	600: 'Semibold',
	700: 'Bold',
	800: 'Extra Bold',
	900: 'Black'
};

/** "Semibold" for 600; a weight between the named ones gets its number. */
export const weightName = (weight: number) => WEIGHT_NAMES[weight] ?? `Weight ${weight}`;

export const sourceOf = (face: FontFace) => face.source ?? 'google';

/** The face's stack, as it goes into `font-family`. */
export const stackOf = (face: FontFace) => `"${face.family}", ${face.fallback}`;

/** Where the face loads from, in a line. */
export function loadsFrom(face: FontFace): string {
	switch (sourceOf(face)) {
		case 'google':
			return 'Google Fonts, free under the Open Font License.';
		case 'files': {
			const count = face.files?.length ?? 0;
			return count
				? `The brand's own font files (${count === 1 ? 'one file' : `${count} files`}), served with this kit.`
				: 'The brand’s own font files, but none are on file yet.';
		}
		case 'system':
			return 'Installed on the reader’s computer; nothing is loaded. Where it is missing, the fallback takes over.';
	}
}

/** The family's page on Google Fonts. */
export const googleSpecimen = (face: FontFace) => `https://fonts.google.com/specimen/${face.family.replaceAll(' ', '+')}`;

/** The Google Fonts stylesheet of one face with its weights. */
export const googleHref = (face: FontFace) =>
	`https://fonts.googleapis.com/css2?family=${face.family.replaceAll(' ', '+')}:wght@${[...face.weights].sort((a, b) => a - b).join(';')}&display=swap`;

/** The `<link>` tags that load a Google face. */
export const googleLink = (face: FontFace) =>
	[
		'<link rel="preconnect" href="https://fonts.googleapis.com" />',
		'<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
		`<link rel="stylesheet" href="${googleHref(face)}" />`
	].join('\n');

const FORMATS: Record<string, string> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

/** The format of a font file, from what it says or its address. */
export function formatOf(url: string, format?: string): string | undefined {
	if (format) return format;
	const ext = url.split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? '';
	return FORMATS[ext];
}

/**
 * A font file's address as the page uses it: one on this server (`/sources/...`, stored without the
 * brand's prefix) goes through `address` (the page's `at`); one elsewhere stays as it is.
 */
export const onServer = (url: string, address: (path: string) => string = (path) => path) =>
	url.startsWith('/') && !url.startsWith('//') ? address(url) : url;

/** An address as it is written into a stylesheet that may live anywhere: absolute, on this server. */
export function absolute(url: string, origin: string): string {
	try {
		return new URL(url, origin).href;
	} catch {
		return url;
	}
}

/**
 * The `@font-face` rules of a face with files, as text to copy. Shown and copied only, never put
 * into the page: the addresses came from the brand's material.
 */
export function fontFaceRules(face: FontFace, origin: string, address?: (path: string) => string): string {
	return (face.files ?? [])
		.map((file) => {
			const format = formatOf(file.url, file.format);
			const src = `url(${JSON.stringify(absolute(onServer(file.url, address), origin))})${format ? ` format("${format}")` : ''}`;
			return [
				'@font-face {',
				`\tfont-family: ${JSON.stringify(face.family)};`,
				`\tsrc: ${src};`,
				`\tfont-weight: ${file.weight};`,
				`\tfont-style: ${file.style};`,
				'\tfont-display: swap;',
				'}'
			].join('\n');
		})
		.join('\n\n');
}

/** The name a file is saved under when downloaded: the end of its address. */
export function fileName(url: string): string {
	const name = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() ?? '');
	return name || 'font';
}

/** The characters a specimen shows. Accented letters, because brands write more than English. */
export const GLYPHS = {
	upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
	lower: 'abcdefghijklmnopqrstuvwxyz',
	numerals: '0123456789',
	punctuation: '& ! ? . , : ; ‘ ’ “ ” ( ) [ ] – — / @ # % € $ £',
	accents: 'Ä Ö Ü ä ö ü ß É é È è Ç ç Ñ ñ Ø ø Å å'
};

/** Pairs that code must keep apart. */
export const CODE_GLYPHS = '0O o 1lI| {} [] () <= >= != => === ~ ` " \'';
