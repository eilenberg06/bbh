/**
 * Where each typeface of a brand's look stands: its file is loaded, it is on Google Fonts, it is a
 * face the reader's own machine has, or it is missing, with the reason in the person's words and
 * the face that is shown in its place. A page that sets a face it cannot load shows a fallback
 * without saying so; this says so. Pure and safe in the browser: what only the server can know
 * (what the readers kept, and why not) comes in as `FontNote`s with the studio's state.
 */
import type { FontFace } from './brand.ts';
import type { Look } from './theme.ts';

export type FontRole = 'heading' | 'body' | 'mono';
export const FONT_ROLES: FontRole[] = ['heading', 'body', 'mono'];

export type FontState = 'file' | 'google' | 'system' | 'missing';

/**
 * Why no file of a face was kept. `no-file`: the material names the face and nothing more is
 * known. `too-large`, `blocked` and `licensed` need the reader to record them (the capture does
 * not yet); `not-a-font`: a file was saved but its bytes are no font; `gone`: a file was listed
 * and is no longer on the disk.
 */
export type FontWhy = 'no-file' | 'too-large' | 'licensed' | 'not-a-font' | 'blocked' | 'gone';

/** What the brand's material says about one family, put together on the server (`server/studio/font-notes.ts`). */
export type FontNote = {
	/** The family as the font reading names it. */
	family: string;
	/** True if a font file of it is kept and can be served. */
	kept: boolean;
	/** Where the kept file came from: read from the website, or brought as a file. */
	from?: 'website' | 'upload';
	why?: FontWhy;
	/** The address the site loaded the face from, where the reader recorded it. Only its host is looked at. */
	url?: string;
};

export type FaceStatus = {
	role: FontRole;
	family: string;
	state: FontState;
	/** For a face loaded from a file: where the file came from. */
	from?: 'website' | 'upload';
	/** For a missing face: one plain sentence saying why. */
	reason?: string;
	/** For a missing or a system face: what is shown where the face itself is not there. */
	standIn?: string;
};

/** A name folded for comparing: "Söhne Breit" and "sohne-breit" are the same family. */
export const fontKey = (family: string) =>
	family
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

/** Hosts of services that rent typefaces out: a face served from one may not be copied. */
const LICENSED: [RegExp, string][] = [
	[/(^|\.)typekit\.(net|com)$/, 'Adobe Fonts'],
	[/(^|\.)fonts\.adobe\.com$/, 'Adobe Fonts'],
	[/(^|\.)fonts\.(com|net)$/, 'Fonts.com'],
	[/(^|\.)typography\.com$/, 'Cloud.typography'],
	[/(^|\.)myfonts\.(net|com)$/, 'MyFonts']
];

/** The licensed font service an address belongs to ("Adobe Fonts" for use.typekit.net), or `undefined`. */
export function licensedService(url: string | undefined): string | undefined {
	if (!url) return undefined;
	let host: string;
	try {
		host = new URL(url.includes('://') ? url : `https://${url}`).hostname.toLowerCase();
	} catch {
		return undefined;
	}
	return LICENSED.find(([pattern]) => pattern.test(host))?.[1];
}

/** Faces an operating system brings along; set without a file, one of these is meant as a system face. */
const SYSTEM_FACES = new Set(
	[
		'Arial', 'Arial Black', 'Helvetica', 'Helvetica Neue', 'Times', 'Times New Roman', 'Georgia', 'Verdana', 'Tahoma', 'Trebuchet MS',
		'Courier', 'Courier New', 'Segoe UI', 'Calibri', 'Cambria', 'Consolas', 'Palatino', 'Palatino Linotype', 'Lucida Grande',
		'Lucida Console', 'San Francisco', 'SF Pro', 'SF Pro Text', 'SF Pro Display', 'SF Mono', 'Menlo', 'Monaco', 'Impact',
		'Gill Sans', 'Optima', 'Futura', 'Avenir', 'Avenir Next', 'Baskerville', 'Didot', 'American Typewriter', 'Comic Sans MS',
		'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', '-apple-system', 'BlinkMacSystemFont', 'sans-serif', 'serif', 'monospace'
	].map(fontKey)
);

const GENERIC: Record<string, string> = {
	'ui-sans-serif': "the device's own sans-serif",
	'system-ui': "the device's own sans-serif",
	'-apple-system': "the device's own sans-serif",
	blinkmacsystemfont: "the device's own sans-serif",
	'sans-serif': "the device's own sans-serif",
	'ui-serif': "the device's own serif",
	serif: "the device's own serif",
	'ui-monospace': "the device's own monospace",
	monospace: "the device's own monospace",
	'ui-rounded': "the device's own rounded face",
	cursive: "the device's own script face",
	fantasy: "the device's own display face"
};

/** What a fallback list shows first, in plain words: "Georgia", or "the device's own serif". */
export function standInOf(fallback: string | undefined): string {
	const first = (fallback ?? '').split(',')[0]?.trim().replace(/^["']+|["']+$/g, '') ?? '';
	if (!first) return "the device's own face";
	return GENERIC[first.toLowerCase()] ?? first;
}

/** The sentence for a face that has no file, from what is known. */
export function missingReason(family: string, note: FontNote | undefined): string {
	const service = licensedService(note?.url);
	if (service || note?.why === 'licensed')
		return `${family} comes from ${service ?? 'a licensed font service'}, which rents it out to the website only, so its file was not copied.`;
	switch (note?.why) {
		case 'too-large':
			return `The font file of ${family} was too large to keep.`;
		case 'not-a-font':
			return `The file the site served for ${family} could not be read as a font.`;
		case 'blocked':
			return `The font file of ${family} sits at an address the reader does not open.`;
		case 'gone':
			return `The font file kept for ${family} is no longer there.`;
		case 'no-file':
			return note.from === 'upload'
				? `The brand's material names ${family}, but no font file of it came with it.`
				: `No font file could be read from the site for ${family}.`;
		default:
			return `No font file of ${family} is among the brand's material.`;
	}
}

function statusOf(role: FontRole, face: FontFace, notes: Map<string, FontNote>): FaceStatus {
	const family = face.family;
	const note = notes.get(fontKey(family));
	const source = face.source ?? 'google';
	if (source === 'google') return { role, family, state: 'google' };
	if (source === 'files' && face.files?.length) return { role, family, state: 'file', ...(note?.from ? { from: note.from } : {}) };
	const standIn = standInOf(face.fallback);
	if (source === 'system' && SYSTEM_FACES.has(fontKey(family))) return { role, family, state: 'system', standIn };
	// Said to load from files but none is named: whatever the note says, the file is not there.
	const known = source === 'files' && (!note || note.kept) ? { family, kept: false, why: 'gone' as const } : note;
	return { role, family, state: 'missing', reason: missingReason(family, known), standIn };
}

/**
 * The standing of the heading, body and mono face of a look, in that order. `context.fonts` is
 * what the server knows about the brand's material (`StudioState.fonts`); without it a missing
 * face is still found, with the plainest reason.
 */
export function fontStatus(look: Pick<Look, 'fonts'>, context: { fonts?: FontNote[] | null } = {}): FaceStatus[] {
	const notes = new Map<string, FontNote>();
	for (const note of context.fonts ?? []) {
		const key = fontKey(note.family);
		const before = notes.get(key);
		// Of two notes on one family, the one with a kept file says where it stands.
		if (!before || (note.kept && !before.kept)) notes.set(key, note);
	}
	return FONT_ROLES.map((role) => statusOf(role, look.fonts[role], notes));
}

/** How a face's standing reads after its name, in a few words. */
export function standingWords(status: FaceStatus): string {
	switch (status.state) {
		case 'google':
			return 'Google Fonts';
		case 'file':
			return status.from === 'upload' ? 'loaded from an uploaded file' : status.from === 'website' ? 'loaded from the site' : "loaded from the brand's own file";
		case 'system':
			return `a system face, shown where it is installed, else in ${status.standIn}`;
		case 'missing':
			return 'missing';
	}
}

const ROLE_WORDS: Record<FontRole, string> = { heading: 'headings', body: 'text', mono: 'code' };

/** The statuses with one entry per family: a face that sets headings and text is said once, with both roles. */
export function byFamily(statuses: FaceStatus[]): (FaceStatus & { roles: string })[] {
	const grouped = new Map<string, FaceStatus & { roles: string }>();
	for (const status of statuses) {
		const key = fontKey(status.family);
		const before = grouped.get(key);
		if (before) before.roles = `${before.roles} and ${ROLE_WORDS[status.role]}`;
		else grouped.set(key, { ...status, roles: ROLE_WORDS[status.role] });
	}
	return [...grouped.values()];
}
