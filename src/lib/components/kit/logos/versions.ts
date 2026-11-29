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
	'logo-on-dark.svg': { ground: 'dark', use: 'On dark backgrounds and photographs.' },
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
 * The versions to show: every known one that is available, in the known order, then any other
 * available export of the logo group (a version added later still appears), without the pack and
 * the animated logo.
 */
export function versionsOf(exports: ExportEntry[]): Version[] {
	const usable = exports.filter((entry) => available(entry) && entry.file !== PACK && entry.file !== ANIMATED);
	const known = Object.keys(KNOWN).flatMap((file) => usable.filter((entry) => entry.file === file));
	const others = usable.filter((entry) => entry.group === 'logo' && !(entry.file in KNOWN));
	return [...known, ...others].map((entry) => ({
		...entry,
		...(KNOWN[entry.file] ?? { ground: 'light', use: entry.what }),
		preview: PICTURE.test(entry.file)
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
 * Which version to put on each ground: the one made for it if the pack has it, else the logo
 * itself. A logo that gets lost on the light ground (a pale or nearly white one) is shown there in
 * black, as a designer would set it, rather than as an empty tile.
 */
export function forGround(exports: ExportEntry[], ground: Ground, brandTextIsLight: boolean, logoReads: boolean): ExportEntry | undefined {
	if (ground === 'dark') return availableFile(exports, 'logo-on-dark.svg') ?? (logoReads ? undefined : availableFile(exports, 'logo-mono-white.svg'));
	if (ground === 'brand' && !logoReads) return availableFile(exports, brandTextIsLight ? 'logo-mono-white.svg' : 'logo-mono-black.svg');
	if (ground === 'light' && !logoReads) return availableFile(exports, 'logo-mono-black.svg');
	return undefined;
}
