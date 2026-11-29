import type { ExportEntry } from '#lib/exports.ts';
import type { Ground } from './geometry.ts';

/**
 * The versions of the logo the kit's Logos page offers, picked from the brand's exports. The file
 * names are the logo pack's contract (work package "logos" in `docs/plan-platform.md`); a version
 * is shown only when its export exists and can be had, so the page is complete with whatever is
 * there: today the logo itself, later the whole pack.
 */

export type VersionInfo = {
	/** The ground its preview sits on. `none`: the file brings its own (an icon on the brand background). */
	ground: Ground | 'none';
	/** Its size in pixels, when it has a fixed one. */
	size?: string;
	/** Where it is used, in a few words. */
	use: string;
	/** Previews that are wide pictures take the full row. */
	wide?: boolean;
};

/** The known versions, in the order a person looks for them: the logo, its one-colour versions, icons, social. */
export const KNOWN: Record<string, VersionInfo> = {
	'logo.svg': { ground: 'light', use: 'The master file, at any size. Use it wherever SVG works.' },
	'logo.png': { ground: 'light', size: '1024 wide', use: 'Where SVG does not work: documents, slides, email.' },
	'logo-on-light.svg': { ground: 'light', use: 'On light backgrounds, with any part that would vanish there set in the text colour.' },
	'logo-on-dark.svg': { ground: 'dark', use: 'On dark backgrounds and photographs.' },
	'logo-on-primary.svg': { ground: 'brand', use: 'On the brand colour: the logo as it is where it reads there, else in one colour.' },
	'logo-mono-black.svg': { ground: 'light', use: 'In one colour: print, stamps, engraving, light backgrounds.' },
	'logo-mono-white.svg': { ground: 'dark', use: 'In one colour, knocked out of dark or busy backgrounds.' },
	'favicon.svg': { ground: 'light', use: 'The icon in browser tabs.' },
	'favicon.ico': { ground: 'light', use: 'The icon in browser tabs, for older browsers.' },
	'favicon-32.png': { ground: 'light', size: '32 × 32', use: 'The tab icon as a picture.' },
	'apple-touch-icon.png': { ground: 'none', size: '180 × 180', use: 'The home screen icon on iPhone and iPad.' },
	'icon-192.png': { ground: 'none', size: '192 × 192', use: 'The app icon on Android and in a web app manifest.' },
	'icon-512.png': { ground: 'none', size: '512 × 512', use: 'The large app icon: install prompts, splash screens.' },
	'avatar.png': { ground: 'none', size: '800 × 800', use: 'The profile picture on social networks.' },
	'og-image.png': { ground: 'none', size: '1200 × 630', use: 'The picture shown when a link is shared.', wide: true }
};

/** The logo pack as one download. Offered as a button, not as a card. */
export const PACK = 'logos.zip';
/** The animated logo has a section of its own. */
export const ANIMATED = 'logo-animated.svg';

export type Version = ExportEntry & VersionInfo & { preview: boolean };

const PICTURE = /\.(svg|png|ico|jpe?g|webp|gif)$/i;

/** Whether an export can be downloaded right now. */
export const available = (entry: ExportEntry | undefined): entry is ExportEntry => Boolean(entry && !entry.unavailable);

/**
 * The versions to show: every known one in the known order, then any other export of the logo
 * group (a version added later still appears), without the pack and the animated logo. A version
 * the pack could not make (a one-colour version of a raster logo) is listed with its reason and
 * no preview or download, so the page says why it is missing instead of showing a broken tile.
 * Before the logo itself can be had there is nothing to list.
 */
export function versionsOf(exports: ExportEntry[]): Version[] {
	if (!available(exports.find((entry) => entry.file === 'logo.svg')) && !exports.some((entry) => entry.group === 'logo' && available(entry))) return [];
	const listed = exports.filter((entry) => entry.file !== PACK && entry.file !== ANIMATED && (entry.file in KNOWN || entry.group === 'logo'));
	const known = Object.keys(KNOWN).flatMap((file) => listed.filter((entry) => entry.file === file));
	const others = listed.filter((entry) => !(entry.file in KNOWN));
	return [...known, ...others].map((entry) => ({
		...entry,
		...(KNOWN[entry.file] ?? { ground: 'light', use: entry.what }),
		preview: available(entry) && PICTURE.test(entry.file)
	}));
}

/** One export by file name, if it is available. */
export const availableFile = (exports: ExportEntry[], file: string) => exports.find((entry) => entry.file === file && !entry.unavailable);

/**
 * The tags that put the icons and the share picture into a website's `<head>`, for the versions
 * that exist. Empty when there is none. The icons are addressed at the site's root, where they are
 * meant to be copied. The share picture must be an absolute address, so it points at this server
 * until someone copies it too: `absolute` turns an export's address into one (the origin and the
 * brand's prefix).
 */
export function headTags(exports: ExportEntry[], absolute: (href: string) => string): string {
	const has = (file: string) => Boolean(availableFile(exports, file));
	const lines = [
		has('favicon.ico') && '<link rel="icon" href="/favicon.ico" sizes="32x32">',
		has('favicon.svg') && '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
		!has('favicon.svg') && !has('favicon.ico') && has('favicon-32.png') && '<link rel="icon" href="/favicon-32.png" type="image/png">',
		has('apple-touch-icon.png') && '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
		has('og-image.png') && `<meta property="og:image" content="${absolute(availableFile(exports, 'og-image.png')!.href)}">`,
		has('og-image.png') && '<meta name="twitter:card" content="summary_large_image">'
	];
	return lines.filter(Boolean).join('\n');
}

/**
 * The versions that may go on a ground, in the order a designer would try them: the logo itself
 * first where it is made for that ground, then the version made for it, then one colour. On the
 * brand colour the one-colour version that matches the text there comes first.
 */
export function candidatesFor(ground: Ground, brandTextIsLight: boolean): string[] {
	if (ground === 'light') return ['logo.svg', 'logo-on-light.svg', 'logo-mono-black.svg'];
	if (ground === 'dark') return ['logo-on-dark.svg', 'logo.svg', 'logo-mono-white.svg'];
	// The pack's version made for the brand colour first: it is the logo as it is where that reads.
	const mono = brandTextIsLight ? ['logo-mono-white.svg', 'logo-mono-black.svg'] : ['logo-mono-black.svg', 'logo-mono-white.svg'];
	return ['logo-on-primary.svg', 'logo.svg', ...mono];
}

/** Where a logo is placed on one ground of the Logos page: which file, and the ground it is shown on. */
export type Placement = {
	/** The ground the page is about. */
	ground: Ground;
	/** The file shown: `logo.svg` (the logo itself) or a version of the pack. */
	file: string;
	/** The share of the shown file's outline that reads on the ground it is shown on. */
	reads: number;
	/** The ground it is shown on: the same, unless nothing reads there. */
	on: Ground;
	/** True when no version reads on `ground`. */
	lost: boolean;
};

/**
 * The version to show on a ground. The brand's own logo wins wherever it reads (`reads`, see
 * `measure`): a one-colour version stands in only where the logo really disappears. Among the
 * versions, the first that reads comfortably (`enough` of its outline at 4.5 to 1, in `strong`),
 * else the first that reads at all: a lifted dark version that only just passes gives way to the
 * white one (Klarna's violet-grey). When
 * none reads, the logo itself, moved to the ground where it reads best, so the page never shows a
 * tile with nothing to see. A file without a measurement is not available.
 */
export function place(
	ground: Ground,
	candidates: string[],
	reads: Record<string, Record<Ground, number> | undefined>,
	enough: number,
	strong: Record<string, Record<Ground, number> | undefined> = {}
): Placement {
	for (const file of candidates) {
		// The brand's own logo needs only to read; a version is preferred to another only when it reads comfortably.
		const share = file === 'logo.svg' ? reads[file]?.[ground] : strong[file]?.[ground];
		if (share !== undefined && share >= enough) return { ground, file, reads: reads[file]?.[ground] ?? share, on: ground, lost: false };
	}
	for (const file of candidates) {
		const share = reads[file]?.[ground];
		if (share !== undefined && share >= enough) return { ground, file, reads: share, on: ground, lost: false };
	}
	const own = reads['logo.svg'];
	const best = own ? (Object.entries(own) as [Ground, number][]).sort((a, b) => b[1] - a[1])[0] : undefined;
	return { ground, file: 'logo.svg', reads: best?.[1] ?? 1, on: best?.[0] ?? ground, lost: true };
}

/**
 * The choice without measuring the pack's versions, kept for the printed kit (`/kit/print`), which
 * has only the logo's own measurement: the version made for a ground if the pack has it, else the
 * logo. A logo that gets lost on light is set in black there.
 */
export function forGround(exports: ExportEntry[], ground: Ground, brandTextIsLight: boolean, logoReads: boolean): ExportEntry | undefined {
	if (ground === 'dark') return availableFile(exports, 'logo-on-dark.svg') ?? (logoReads ? undefined : availableFile(exports, 'logo-mono-white.svg'));
	if (ground === 'brand' && !logoReads) return availableFile(exports, brandTextIsLight ? 'logo-mono-white.svg' : 'logo-mono-black.svg');
	if (ground === 'light' && !logoReads) return availableFile(exports, 'logo-mono-black.svg');
	return undefined;
}
