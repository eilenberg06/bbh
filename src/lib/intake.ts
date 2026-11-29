/**
 * What a customer brings along: the sources of a brand. A source is one website, one PDF, one
 * social profile, one text or one file. Reading a source produces an `Extract`: what it says about
 * the brand, in one shape whatever the source was. Shared by the server and the pages; nothing
 * here touches the server.
 */

export const SOURCE_KINDS = ['website', 'pdf', 'social', 'text', 'image', 'video', 'logo', 'font'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_NAMES: Record<SourceKind, string> = {
	website: 'Website',
	pdf: 'PDF',
	social: 'Social profile',
	text: 'Text',
	image: 'Image',
	video: 'Video',
	logo: 'Logo',
	font: 'Font'
};

/** queued: waiting to be read. reading: being read. read: `extract` is there. failed: `error` says why. */
export type SourceStatus = 'queued' | 'reading' | 'read' | 'failed';

/** A file that was uploaded, kept in the source's own folder. */
export type SourceFile = {
	/** The name the person gave it, for showing only. */
	name: string;
	/** Media type, for example `application/pdf` or `image/png`. */
	type: string;
	size: number;
	/** File name inside the source's folder. Served at `/sources/<source id>/<path>`. */
	path: string;
};

export type Source = {
	id: string;
	kind: SourceKind;
	/** What to call it in lists: the host of a website, the file name, the first words of a text. */
	name: string;
	addedAt: string;
	status: SourceStatus;
	error?: string;
	/** A website or a social profile: its address. For a website, `guidelineUrl` may name its brand-guideline site. */
	url?: string;
	guidelineUrl?: string;
	/** An uploaded file (pdf, image, video, logo, font). */
	file?: SourceFile;
	/** A pasted text, whole. */
	text?: string;
	/** A website is read by a capture (`/capture/<id>`); this is its id. */
	captureId?: string;
	/** What reading it found. Set when `status` is `read`. */
	extract?: Extract;
	/**
	 * Set on a picture an image model made for a brand from an idea (`generate_pictures`), never on
	 * the brand's own material: the whole prompt it was made from, the model, and when (ISO date).
	 */
	generated?: { prompt: string; model: string; at: string };
};

/** A colour seen in a source. `share` is 0 to 1 of the area or of the mentions, 0 if unknown. */
export type SeenColor = { hex: string; share: number; where: string; name?: string };

/** A typeface seen in a source. `file` is set if the source carried the font file itself. */
export type SeenFont = {
	family: string;
	weights: number[];
	where: string;
	file?: string;
	role?: 'heading' | 'body' | 'mono';
	/** The part of a site's text set in this family, 0 to 1, where a reading measured it. */
	share?: number;
	/** The style of the face in `file`, where the file says. */
	style?: 'normal' | 'italic';
	/** The licence the file names: its usual name where it is a known one ("SIL Open Font License"), else its own words, shortened. */
	license?: string;
};

/** A logo found in a source, as a file in the source's folder. */
export type SeenLogo = {
	file: string;
	/** `lockup`: a mark with the name beside or below it. */
	kind: 'wordmark' | 'mark' | 'lockup' | 'favicon' | 'unknown';
	format: 'svg' | 'raster';
	width?: number;
	height?: number;
	/** True if it is drawn for a dark background (light artwork). */
	onDark?: boolean;
	/** Words set as live text in an SVG (`<text>`), not as outlines: they only look right where the font is installed. */
	liveText?: string[];
};

export type SeenImage = {
	file: string;
	width: number;
	height: number;
	alt?: string;
	where?: string;
	/** A smaller copy of the same picture, for lists; not a picture of its own. */
	preview?: string;
};

export type SeenVideo = { file: string; poster?: string; seconds?: number; width?: number; height?: number };

/**
 * What one source says about the brand. Every part is optional: a font file has only `fonts`, a
 * pasted text only `text`. Files named here live in the source's folder.
 */
export type Extract = {
	/** One or two sentences on what was found, for the person. */
	summary: string;
	/** The readable words of the source, at most about 20,000 characters. Voice and strategy are read from this. */
	text?: string;
	/** Facts stated outright: the name, a tagline, a description, account handles. */
	facts?: { name?: string; tagline?: string; description?: string; handles?: string[] };
	colors?: SeenColor[];
	fonts?: SeenFont[];
	logos?: SeenLogo[];
	images?: SeenImage[];
	videos?: SeenVideo[];
	/** Pictures of the pages of a document (a PDF), in page order. Not pictures of the brand. */
	pages?: SeenImage[];
	/** Lines of copy as they stand, sorted by where they were used. */
	copy?: { headlines: string[]; body: string[]; buttons: string[] };
	/** Radii in px, by how often they were seen (most frequent first). */
	radii?: number[];
	/** Shadows as CSS `box-shadow` values. */
	shadows?: string[];
	/** Transition durations in ms and easings as CSS values. */
	motion?: { durations: number[]; easings: string[] };
	/** What could not be read, and why, in plain words. */
	notes: string[];
};

/** The address a file of a source is served at. */
export const sourceFileUrl = (sourceId: string, path: string) =>
	`/sources/${encodeURIComponent(sourceId)}/${path.split('/').map(encodeURIComponent).join('/')}`;

/** The kind a file most likely is, from its media type and name. `undefined` if it is none we read. */
export function kindOfFile(name: string, type: string): SourceKind | undefined {
	const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
	if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
	if (/^font\//.test(type) || ['woff', 'woff2', 'ttf', 'otf'].includes(ext)) return 'font';
	if (type === 'image/svg+xml' || ext === 'svg') return 'logo';
	if (/^image\//.test(type) || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(ext)) return 'image';
	if (/^video\//.test(type) || ['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video';
	if (/^text\//.test(type) || ['txt', 'md'].includes(ext)) return 'text';
	return undefined;
}
