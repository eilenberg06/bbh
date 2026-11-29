import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { converter, formatHex, parse } from 'culori';
import type { SeenLogo, Source } from '#lib/intake.ts';
import type { Browser } from 'playwright';
import { withBrowser } from '../../browsers.ts';
import { launchBrowser } from '../../capture/crawl/crawl.ts';
import { listSources, sourcePath } from '../../intake/sources.ts';
import { checkedSvg } from '../../logo.ts';
import type { Adopter, Evidence, LogoReading } from '../index.ts';

/**
 * The brand's own logo, as checked SVG: an uploaded logo first, then one found on the brand's site
 * or in its documents. Where the brand has no vector, a raster logo of a usable size (an upload
 * first, then the site's) is adopted wrapped in an SVG that holds it as a PNG `data:` image, so
 * everything that expects the chosen logo as SVG still works; its note says it is a picture, and
 * the audit asks for a vector original. A vector favicon comes last.
 *
 * Two things a page needs to show a logo readably are settled here. A logo drawn in `currentColor`
 * (it takes the colour of the text around it) gets the colour the site shows it in: stored as it
 * is, it comes out black or white by chance. And the ground the logo is made for is written on its
 * root as `data-ground="light"` or `"dark"` (light artwork is made for a dark ground) and in the
 * note, so a page or an export can put it on a plate it shows on.
 *
 * An uploaded logo is read from what its reader stored (`extract.logos`, a cleaned `logo.svg` in
 * the source's folder) and, where there is no such reading, from the uploaded file itself: the
 * same checks (`checkedSvg`) apply either way.
 */

/** Larger than this, an SVG is a scan or an illustration rather than a logo. */
const MAX_BYTES = 2 * 1024 * 1024;

type Candidate = {
	/** Lower is better: 0 uploaded, 1 the site or a document, 2 a favicon. */
	rank: number;
	/** Drawn for a dark background: second choice to the version for light ones. */
	onDark: boolean;
	read: () => Promise<string>;
	source: Source;
	/** For the person: "the uploaded logo acme.svg". */
	what: string;
	confidence: number;
};

const isSvgFile = (name: string, type?: string) => type === 'image/svg+xml' || /\.svg$/i.test(name);

async function fileText(file: string): Promise<string> {
	const { size } = await stat(file);
	if (size > MAX_BYTES) throw new Error(`it is ${(size / 1e6).toFixed(1)} MB, too large for a logo`);
	return readFile(file, 'utf8');
}

/** A file of a capture's folder; never one outside it. */
function within(dir: string, file: string): string {
	const at = path.resolve(dir, file);
	if (!at.startsWith(path.resolve(dir) + path.sep)) throw new Error(`${file} is outside the capture's folder`);
	return at;
}

/** `checkedSvg`, with its reasons put in words that fit a file someone brought (it was written for model replies). */
function checked(text: string): string {
	try {
		return checkedSvg(text, 'logo');
	} catch (e) {
		const message = e instanceof Error ? e.message : String(e);
		if (/without an SVG/.test(message)) throw new Error('it is not an SVG');
		if (/broken/.test(message)) throw new Error('the SVG does not parse');
		throw new Error('it contains scripts or references to outside files');
	}
}

/** A file named in a source's extract, inside that source's folder. */
const inSource = (source: Source, file: string) => () => fileText(sourcePath(source.id, ...file.split('/')));

function fromExtract(source: Source, logo: SeenLogo, rank: number): Candidate | undefined {
	if (logo.format !== 'svg') return undefined;
	const favicon = logo.kind === 'favicon';
	return {
		rank: favicon ? 2 : rank,
		onDark: !!logo.onDark,
		read: inSource(source, logo.file),
		source,
		what: rank === 0 ? `the uploaded logo ${source.name}` : `the ${favicon ? 'favicon' : 'logo'} found in ${source.name}`,
		confidence: favicon ? 0.5 : rank === 0 ? 0.95 : 0.85
	};
}

async function candidates(evidence: Evidence): Promise<Candidate[]> {
	const found: Candidate[] = [];
	// Every source, not only the read ones: an uploaded SVG is usable even where no reader has looked at it yet.
	const sources = await listSources().catch(() => evidence.sources);
	for (const source of sources.filter((entry) => entry.kind === 'logo')) {
		const seen = (source.extract?.logos ?? []).flatMap((logo) => fromExtract(source, logo, 0) ?? []);
		if (seen.length) found.push(...seen);
		else if (source.file && isSvgFile(source.file.name, source.file.type))
			found.push({
				rank: 0,
				onDark: false,
				read: inSource(source, source.file.path),
				source,
				what: `the uploaded logo ${source.file.name}`,
				confidence: 0.95
			});
	}
	for (const { source, extract } of evidence.extracts) {
		if (source.kind === 'logo') continue;
		for (const logo of extract.logos ?? []) {
			const candidate = fromExtract(source, logo, 1);
			if (candidate) found.push(candidate);
		}
	}
	const captured = evidence.captured;
	if (captured) {
		const site = captured.source.name;
		for (const entry of captured.brand.logos) {
			const { svg, file, kind, onDark } = entry.value;
			const read = svg
				? async () => svg
				: file && /\.svg$/i.test(file)
					? () => fileText(within(captured.dir, file))
					: undefined;
			if (!read) continue;
			const favicon = kind === 'favicon';
			found.push({
				rank: favicon ? 2 : 1,
				onDark: !!onDark,
				read,
				source: captured.source,
				what: favicon ? `the favicon of ${site}` : `the ${entry.role || 'logo'} of ${site}`,
				confidence: favicon ? 0.5 : Math.min(0.9, entry.confidence || 0.8)
			});
		}
		const favicon = captured.brand.assets.favicon;
		if (favicon && /\.svg$/i.test(favicon))
			found.push({
				rank: 2,
				onDark: false,
				read: () => fileText(within(captured.dir, favicon)),
				source: captured.source,
				what: `the favicon of ${site}`,
				confidence: 0.5
			});
	}
	// Stable: within a rank, the version for light backgrounds first, then the order they were found in.
	return found
		.map((candidate, i) => ({ candidate, i }))
		.sort((a, b) => a.candidate.rank - b.candidate.rank || Number(a.candidate.onDark) - Number(b.candidate.onDark) || a.i - b.i)
		.map(({ candidate }) => candidate);
}

/** What a person can check about the SVG: its size and whether it sets live text. */
function describeSvg(svg: string): string {
	const box = svg.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
	const size = box ? `${Math.round(Number(box[1]))} by ${Math.round(Number(box[2]))}` : undefined;
	const font = svg.match(/<text\b[^>]*font-family\s*=\s*["']([^"',]+)/)?.[1]?.trim();
	const text = /<text\b/.test(svg);
	return [`vector${size ? `, ${size}` : ''}`, text ? `with live text${font ? ` (${font}, which may be missing where it is shown)` : ''}` : '']
		.filter(Boolean)
		.join(', ');
}

// ------------------------------------------------------------------ colour and ground

const toOklch = converter('oklch');

/** The colours an SVG paints with, as hex, each as often as it is used. */
function paints(svg: string): string[] {
	const found: string[] = [];
	// The whole attribute value, or the whole declaration in a style: `rgb(247, 248, 248)` has a `)`
	// that a shorter match would cut off, and then no colour would be read at all.
	const values = [
		...[...svg.matchAll(/\b(?:fill|stroke|stop-color)\s*=\s*(["'])(.*?)\1/gi)].map((match) => match[2]),
		...[...svg.matchAll(/(?:^|[\s;{"'])(?:fill|stroke|stop-color)\s*:\s*([^;}"'<]+)/gi)].map((match) => match[1])
	];
	for (const raw of values) {
		const value = raw.replace(/!important/i, '').trim();
		if (/^(none|transparent|currentcolor|inherit)$/i.test(value) || value.startsWith('url(')) continue;
		const color = parse(value);
		if (color && (color.alpha ?? 1) > 0.05) found.push(formatHex(color));
	}
	return found;
}

/** The lightness of what the logo draws, from a small render: the share of its drawn pixels that are light. */
function renderedLightShare(svg: string): number | undefined {
	try {
		const size = new Resvg(svg, { font: { loadSystemFonts: false } });
		const fitTo = size.width >= size.height ? { mode: 'width' as const, value: 64 } : { mode: 'height' as const, value: 64 };
		const { pixels } = new Resvg(svg, { fitTo, font: { loadSystemFonts: false } }).render();
		let drawn = 0;
		let light = 0;
		for (let i = 0; i < pixels.length; i += 4) {
			if (pixels[i + 3] < 128) continue;
			drawn++;
			if (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2] >= 200) light++;
		}
		return drawn ? light / drawn : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The ground a logo is made for: `dark` when most of what it paints is light (it would vanish on a
 * light page), `light` otherwise. Shapes without a fill of their own are painted black by SVG.
 * Where no colour can be read from the markup, the rendered logo is measured instead of guessing.
 */
export function groundOf(svg: string): 'light' | 'dark' {
	const colors = paints(svg);
	const unpainted = /<(path|rect|circle|ellipse|polygon)\b(?![^>]*\bfill\s*=)/i.test(svg) && !/<(svg|g)\b[^>]*\bfill\s*=/i.test(svg) && !/\bfill\s*:/i.test(svg);
	if (unpainted) colors.push('#000000');
	if (!colors.length) {
		const share = renderedLightShare(svg);
		return share !== undefined && share > 0.5 ? 'dark' : 'light';
	}
	const light = colors.filter((color) => (toOklch(color)?.l ?? 0) >= 0.8).length;
	return light > colors.length / 2 ? 'dark' : 'light';
}

/** Writes the ground on the root element, replacing one that is there. */
export const markGround = (svg: string, ground: 'light' | 'dark') =>
	svg
		.replace(/(<svg\b[^>]*?)\s+data-ground\s*=\s*["'][^"']*["']/i, '$1')
		.replace(/<svg\b/i, `<svg data-ground="${ground}"`);

/** The site's most used text colour on light grounds and on dark ones, from its capture. */
function siteInks(evidence: Evidence): { onLight?: string; onDark?: string } {
	const texts = (evidence.captured?.brand.colors ?? []).filter((entry) => entry.value.usage.text > 0 && parse(entry.value.hex));
	const most = (light: boolean) =>
		texts
			.filter((entry) => (toOklch(entry.value.hex)?.l ?? 0) >= 0.7 === light)
			.sort((a, b) => b.value.usage.text - a.value.usage.text)[0]?.value.hex;
	return { onLight: most(false), onDark: most(true) };
}

/**
 * Gives a `currentColor` logo the colour the site shows it in: its light text if the logo sits on a
 * dark ground there, else its dark text. Unchanged if the SVG does not use `currentColor`.
 */
export function resolveCurrentColor(svg: string, onDark: boolean, inks: { onLight?: string; onDark?: string }): { svg: string; color?: string } {
	if (!/currentcolor/i.test(svg)) return { svg };
	const given = parse((onDark ? inks.onDark : inks.onLight) ?? (onDark ? '#FFFFFF' : '#000000'));
	const color = formatHex(given ?? parse('#000000')!).toUpperCase();
	return { svg: svg.replace(/currentcolor/gi, color), color };
}

// ------------------------------------------------------------------ raster logos

/** A raster logo smaller than this on its longer side is a thumbnail, not a logo to use. */
const MIN_RASTER = 200;
const RASTER = /\.(png|jpe?g|webp|gif|avif)$/i;

type Raster = { png: string; width: number; height: number; ground: 'light' | 'dark' };

/**
 * A raster file as a PNG (resvg, which draws the PNG exports, reads PNG and JPEG but not WebP), with
 * its real size and the ground it is made for. Decoded by Chromium, which reads every format the
 * web uses; nothing in a picture runs.
 */
/** How long turning a raster logo into PNG may take, browser start included. */
export const RASTER_LIMIT_MS = 30_000;

type Launch = () => Promise<Pick<Browser, 'newPage' | 'close'>>;

export async function rasterToPng(bytes: Buffer, { launch = launchBrowser as Launch, limit = RASTER_LIMIT_MS } = {}): Promise<Raster> {
	const type = bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : bytes[0] === 0xff ? 'jpeg' : bytes.subarray(0, 3).toString('latin1') === 'GIF' ? 'gif' : 'png';
	// A browser of the render kind, in its turn, and never longer than the limit: a picture that
	// will not decode must not hold a turn, or adoption, for ever.
	return withBrowser('render', async () => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let browser: Awaited<ReturnType<Launch>> | undefined;
		const late = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error(`turning the picture into PNG took longer than ${Math.round(limit / 1000)} s`)), limit);
		});
		try {
			return await Promise.race([
				(async () => {
					browser = await launch();
					const page = await browser.newPage();
					const seen = await page.evaluate(async (src: string) => {
						const image = new Image();
						image.src = src;
						await image.decode();
						const canvas = document.createElement('canvas');
						canvas.width = image.naturalWidth;
						canvas.height = image.naturalHeight;
						const context = canvas.getContext('2d')!;
						context.drawImage(image, 0, 0);
						const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
						let light = 0;
						let opaque = 0;
						let all = 0;
						for (let i = 0; i < data.length; i += 16) {
							all++;
							if (data[i + 3] < 128) continue;
							opaque++;
							if (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] >= 200) light++;
						}
						return { png: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, light, opaque, all };
					}, `data:image/${type};base64,${bytes.toString('base64')}`);
					// Light artwork with transparency around it, with next to nothing that shows on white
					// (outlines, shading), is made for a dark ground.
					const ground: Raster['ground'] = seen.opaque < seen.all * 0.9 && seen.light > seen.opaque * 0.9 ? 'dark' : 'light';
					return { png: seen.png, width: seen.width, height: seen.height, ground };
				})(),
				late
			]);
		} finally {
			clearTimeout(timer);
			// A browser still starting when the limit passed is closed once it is there.
			await (browser as Awaited<ReturnType<Launch>> | undefined)?.close().catch(() => {});
		}
	});
}

/** The SVG that carries a raster logo: one image at the picture's own size, nothing else. */
const wrapRaster = (raster: Raster) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${raster.width} ${raster.height}" width="${raster.width}" height="${raster.height}" data-ground="${raster.ground}" data-raster="true"><image width="${raster.width}" height="${raster.height}" href="${raster.png}"/></svg>`;

type RasterCandidate = { source: Source; file: string; what: string; confidence: number };

/** Raster logos: uploaded ones first, then the site's; never favicons. */
async function rasterCandidates(evidence: Evidence): Promise<RasterCandidate[]> {
	const found: RasterCandidate[] = [];
	const sources = await listSources().catch(() => evidence.sources);
	for (const source of sources.filter((entry) => entry.kind === 'logo')) {
		const rasters = (source.extract?.logos ?? []).filter((logo) => logo.format === 'raster' && logo.kind !== 'favicon');
		for (const logo of rasters)
			found.push({ source, file: sourcePath(source.id, ...logo.file.split('/')), what: `the uploaded logo ${source.name}`, confidence: 0.8 });
		if (!source.extract?.logos?.length && source.file && RASTER.test(source.file.name))
			found.push({ source, file: sourcePath(source.id, ...source.file.path.split('/')), what: `the uploaded logo ${source.file.name}`, confidence: 0.8 });
	}
	const captured = evidence.captured;
	if (captured)
		for (const entry of captured.brand.logos) {
			const { file, kind } = entry.value;
			if (!file || kind === 'favicon' || !RASTER.test(file)) continue;
			try {
				found.push({ source: captured.source, file: within(captured.dir, file), what: `the logo of ${captured.source.name}`, confidence: 0.6 });
			} catch {
				// A file outside the capture's folder is never read.
			}
		}
	return found;
}

async function readRaster(candidate: RasterCandidate): Promise<{ svg: string; raster: Raster }> {
	const { size } = await stat(candidate.file);
	if (size > MAX_BYTES) throw new Error(`it is ${(size / 1e6).toFixed(1)} MB, too large for a logo`);
	const raster = await rasterToPng(await readFile(candidate.file));
	if (Math.max(raster.width, raster.height) < MIN_RASTER)
		throw new Error(`it is ${raster.width} by ${raster.height} pixels, too small to use as the logo`);
	// The one kind of SVG allowed to carry a `data:` picture: checked like every other logo.
	let svg: string;
	try {
		svg = checkedSvg(wrapRaster(raster), 'logo', { rasters: true });
	} catch {
		throw new Error('it could not be turned into a picture the app can show');
	}
	return { svg, raster };
}

export const adopter: Adopter = {
	area: 'logo',
	async read(evidence): Promise<LogoReading | undefined> {
		const list = await candidates(evidence);
		const rejected: string[] = [];
		const inks = siteInks(evidence);
		const capitalised = (what: string) => `${what[0].toUpperCase()}${what.slice(1)}`;

		const vector = async (candidate: Candidate): Promise<LogoReading | undefined> => {
			let svg: string;
			try {
				svg = checked(await candidate.read());
			} catch (e) {
				rejected.push(`${candidate.what}: ${e instanceof Error ? e.message : String(e)}`);
				return undefined;
			}
			const resolved = resolveCurrentColor(svg, candidate.onDark, inks);
			const ground = groundOf(resolved.svg);
			svg = markGround(resolved.svg, ground);
			const others = list.length - 1 - rejected.length;
			return {
				area: 'logo',
				svg,
				description: candidate.what,
				origin: {
					from: 'captured',
					sources: [candidate.source.id],
					confidence: candidate.confidence,
					note:
						`${capitalised(candidate.what)}: ${describeSvg(svg)}; made for a ${ground} ground.` +
						(resolved.color ? ` It is drawn in the colour of the text around it (currentColor), set here to ${resolved.color} as the site shows it.` : '') +
						(others > 0 ? ` ${others} other logo file${others === 1 ? '' : 's'} found.` : '') +
						(rejected.length ? ` Not used: ${rejected.join('; ')}.` : '')
				}
			};
		};

		// Vectors first; a vector favicon is a poorer logo than a raster logo the brand uploaded or shows.
		for (const candidate of list.filter((entry) => entry.rank < 2)) {
			const found = await vector(candidate);
			if (found) return found;
		}
		for (const candidate of await rasterCandidates(evidence)) {
			try {
				const { svg, raster } = await readRaster(candidate);
				return {
					area: 'logo',
					svg,
					description: candidate.what,
					origin: {
						from: 'captured',
						sources: [candidate.source.id],
						confidence: candidate.confidence,
						note:
							`${capitalised(candidate.what)}: a picture (raster), ${raster.width} by ${raster.height} pixels, kept as it is inside an SVG; made for a ${raster.ground} ground. A vector original is still wanted for print and large sizes.` +
							(rejected.length ? ` Not used: ${rejected.join('; ')}.` : '')
					}
				};
			} catch (e) {
				rejected.push(`${candidate.what}: ${e instanceof Error ? e.message : String(e)}`);
			}
		}
		for (const candidate of list.filter((entry) => entry.rank >= 2)) {
			const found = await vector(candidate);
			if (found) return found;
		}
		// Logo files that all failed the checks are worth saying; no logo at all is not an error.
		if (rejected.length) throw new Error(`no logo file could be used (${rejected.join('; ')})`);
		return undefined;
	}
};
