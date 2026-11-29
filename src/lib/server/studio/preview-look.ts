/**
 * The look of a brand as its material shows it, before anything is adopted: once a website (or a
 * logo, a font, a guideline) has been read, the studio can already wear the brand's colours, faces,
 * corners, surface and motion, show its logo and one of its pictures. This runs the same readers
 * adoption runs, on a draft that is never saved, and writes nothing: no decision, no option, no
 * file. Adoption stays the act that decides; this is only what the pages wear until then.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Draft, Palette } from '#lib/brand.ts';
import { picturesOf } from '#lib/components/kit/applications/applications.ts';
import { MIN_LONG, MIN_SHORT, SAMPLE, detailOf, isPicture } from '#lib/components/kit/applications/detail.ts';
import { sourceFileUrl, type Source } from '#lib/intake.ts';
import type { Look } from '#lib/theme.ts';
import { groundOf } from '../adopt/adopters/logo.ts';
import { readMotion, readRoundness, readSurface } from '../adopt/adopters/shape.ts';
import { readColors } from '../adopt/colors/reading.ts';
import { readFonts, type FontFiles } from '../adopt/fonts/read.ts';
import { gather, type Evidence, type Reading } from '../adopt/index.ts';
import { maybeBrand, perBrand } from '../brands/context.ts';
import { newDraft } from '../draft.ts';
import { SAFE_SEGMENT } from '../files.ts';
import { sourcePath } from '../intake/sources.ts';
import { checkedSvg } from '../logo.ts';

/** What the studio wears before adoption. Addresses are unprefixed: pages show them through `at()`. */
export type PreviewLook = {
	/** Only the parts the material says something about. */
	look: Partial<Look>;
	/** The mode the brand itself appears in (a site dark throughout is `dark`). */
	mode: 'light' | 'dark';
	/** A checked vector logo from the material, for an `<img>`, or `null`. */
	logo: string | null;
	/** One of the brand's own pictures that can carry a panel (`kit/applications/detail.ts`), or `null`. */
	picture: string | null;
};

/** Larger than this, an SVG is a scan or an illustration rather than a logo (as the logo adopter says). */
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
/** A picture file larger than this is not opened just to decide whether to show it. */
const MAX_PICTURE_BYTES = 40 * 1024 * 1024;
/** How many pictures are opened at most, the largest first. */
const PICTURES_TRIED = 6;

/** A file inside a source's folder, or `undefined` for a path that could leave it. */
function inSource(sourceId: string, file: string): string | undefined {
	const parts = file.split('/');
	if (!parts.every((part) => SAFE_SEGMENT.test(part) && !part.includes('..'))) return undefined;
	return sourcePath(sourceId, ...parts);
}

/**
 * The disk as the font reading sees it here: it may look, never copy. A face whose file is still
 * only in the capture's folder comes out without files (it shows in its fallback until adoption
 * copies the file), rather than this preview writing into the brand's folder.
 */
const lookOnly: FontFiles = {
	has(sourceId, file) {
		try {
			const at = inSource(sourceId, file);
			return at !== undefined && fs.statSync(at).isFile();
		} catch {
			return false;
		}
	},
	copyFromCapture: () => false
};

/** One part of the preview; a reader that throws (or has no model) leaves its part out. */
function attempt<T>(read: () => T | undefined): T | undefined {
	try {
		return read();
	} catch {
		return undefined;
	}
}

const failures = (palette: Palette) => palette.checks.filter((check) => !check.pass).length;

/**
 * The palette to wear: the brand's colours as read, unless a text pair does not read; then the
 * reading's own "Repaired for contrast" version, or whichever of its alternatives reads best. A
 * page the person has to work in must be readable, whatever the brand's site gets away with.
 */
export function wearable(reading: Reading<'colors'>): Palette {
	if (!failures(reading.value)) return reading.value;
	const others = (reading.alternatives ?? []).map((alternative, i) => ({ alternative, i }));
	const best = others.sort(
		(a, b) =>
			Number(b.alternative.title === 'Repaired for contrast') - Number(a.alternative.title === 'Repaired for contrast') ||
			failures(a.alternative.value) - failures(b.alternative.value) ||
			a.i - b.i
	)[0]?.alternative.value;
	return best && failures(best) < failures(reading.value) ? best : reading.value;
}

/**
 * A vector logo the readers stored: an uploaded one first, then the website's; never a favicon.
 * It is checked again here (`checkedSvg`) and only its address leaves, for an `<img>`. Of several,
 * the one made for the ground the studio opens on comes first.
 */
function logoOf(evidence: Evidence, mode: 'light' | 'dark'): string | null {
	const found: { address: string; fits: boolean }[] = [];
	const ordered = [...evidence.sources].sort((a, b) => Number(b.kind === 'logo') - Number(a.kind === 'logo'));
	for (const source of ordered) {
		for (const logo of source.extract?.logos ?? []) {
			if (logo.format !== 'svg' || logo.kind === 'favicon') continue;
			try {
				const at = inSource(source.id, logo.file);
				if (!at || fs.statSync(at).size > MAX_LOGO_BYTES) continue;
				const svg = checkedSvg(fs.readFileSync(at, 'utf8'), 'logo');
				found.push({ address: sourceFileUrl(source.id, logo.file), fits: groundOf(svg) === mode });
			} catch {
				// A file that is gone or does not pass the check is no logo to show.
			}
		}
	}
	return (found.find((entry) => entry.fits) ?? found[0])?.address ?? null;
}

/** The file behind a source address (`/sources/<id>/<path>`), or `undefined`. */
function fileOf(address: string): string | undefined {
	const parts = address.split('/').slice(2).map(decodeURIComponent);
	return parts.length >= 2 ? inSource(parts[0], parts.slice(1).join('/')) : undefined;
}

/** Whether the file is a picture worth showing large: the kit's rule for its application pieces. */
async function carries(file: string): Promise<boolean> {
	if (fs.statSync(file).size > MAX_PICTURE_BYTES) return false;
	const image = await loadImage(fs.readFileSync(file));
	if (Math.max(image.width, image.height) < MIN_LONG || Math.min(image.width, image.height) < MIN_SHORT) return false;
	const width = SAMPLE;
	const height = Math.max(1, Math.round((SAMPLE * image.height) / image.width));
	const canvas = createCanvas(width, height);
	const context = canvas.getContext('2d');
	// Transparent parts count as a white ground, as a page would show them.
	context.fillStyle = '#ffffff';
	context.fillRect(0, 0, width, height);
	context.drawImage(image, 0, 0, width, height);
	const { data } = context.getImageData(0, 0, width, height);
	const grey = new Uint8Array(width * height);
	for (let i = 0; i < grey.length; i++) grey[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
	return isPicture({ width: image.width, height: image.height }, detailOf(grey, width, height));
}

/** The largest of the brand's own pictures that passes, as its address. */
async function pictureOf(sources: Source[]): Promise<string | null> {
	// Only what was read, and nothing an image model made: a header picture is the brand's own or none.
	const own = sources.filter((source) => source.status === 'read' && !source.generated);
	for (const picture of picturesOf(own, (path) => path).slice(0, PICTURES_TRIED)) {
		try {
			const file = fileOf(picture.src);
			if (file && (await carries(file))) return picture.src;
		} catch {
			// A file that is gone or cannot be decoded is passed over.
		}
	}
	return null;
}

async function read(draft: Draft | null): Promise<PreviewLook | undefined> {
	const evidence = await gather(draft ?? newDraft(maybeBrand()?.brand.name ?? '', '', '', 'existing'));
	if (!evidence.sources.length) return undefined;
	const look: Partial<Look> = {};
	const colors = attempt(() => readColors(evidence));
	if (colors) look.colors = attempt(() => wearable(colors)) ?? colors.value;
	const fonts = attempt(() => readFonts(evidence, lookOnly));
	if (fonts) look.fonts = fonts.value;
	const roundness = attempt(() => readRoundness(evidence));
	if (roundness) look.roundness = roundness.value;
	const surface = attempt(() => readSurface(evidence));
	if (surface) look.surface = surface.value;
	const motion = attempt(() => readMotion(evidence));
	if (motion) look.motion = motion.value;

	const mode = look.colors?.ownMode ?? 'light';
	const logo = attempt(() => logoOf(evidence, mode)) ?? null;
	const picture = await brandPicture(evidence.sources);
	if (!Object.keys(look).length && !logo && !picture) return undefined;
	return { look, mode, logo, picture };
}

/**
 * The last preview of each brand with what it was read from. The studio's state is put together
 * again after every change, and the colour reading renders the logo, so the same material is read
 * once.
 */
const memo = perBrand(() => ({ key: '', value: undefined as Promise<PreviewLook | undefined> | undefined }));

/** Changes when a source is added, removed, read or read again; nothing else changes the preview. */
function keyOf(sources: Source[]): string {
	const hash = createHash('sha1');
	for (const source of sources) hash.update(JSON.stringify([source.id, source.status, source.captureId ?? '', source.extract ?? null]));
	return hash.digest('hex');
}

/** The last picture found for each brand, with what it was picked from: opening and measuring files once per change of the material. */
const pictureMemo = perBrand(() => ({ key: '', value: undefined as Promise<string | null> | undefined }));

/**
 * One of the brand's own pictures that can carry a panel's header (read, not generated, large and
 * detailed enough by the kit's rule), as an unprefixed address, or `null`. Before and after
 * adoption alike, so the studio's panels get it with the state and do not shift when it arrives.
 * Never throws.
 */
export async function brandPicture(sources: Source[]): Promise<string | null> {
	try {
		if (!sources.some((source) => source.status === 'read' && !source.generated)) return null;
		const kept = pictureMemo();
		const key = keyOf(sources);
		if (kept.key !== key || !kept.value) {
			kept.key = key;
			kept.value = pictureOf(sources).catch(() => null);
		}
		return await kept.value;
	} catch {
		return null;
	}
}

/**
 * The provisional look for the brand in whose context this runs, or `undefined` when nothing has
 * been read or the material shows nothing to wear. Never throws. Every part is read whether or not
 * its step is decided: the decision wins where the look is put together (`lookSoFar`).
 */
export async function previewLook(draft: Draft | null, sources: Source[]): Promise<PreviewLook | undefined> {
	try {
		if (!sources.some((source) => source.status === 'read')) return undefined;
		const kept = memo();
		const key = keyOf(sources);
		if (kept.key !== key || !kept.value) {
			kept.key = key;
			kept.value = read(draft).catch(() => undefined);
		}
		return await kept.value;
	} catch {
		return undefined;
	}
}
