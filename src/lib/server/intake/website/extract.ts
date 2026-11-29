import fs from 'node:fs';
import path from 'node:path';
import { NOTE_NO_KEY, OLD_NOTE_NO_KEY, readByModel, type Brand, type Entry, type Evidence } from '#lib/brand-json.ts';
import type { Extract, SeenColor, SeenFont, SeenImage, SeenLogo } from '#lib/intake.ts';
import { brandName, logoLabel, logoText, looksLikeTagline, taglineOf } from './name.ts';
import { readSiteFacts } from './site.ts';
import { plainReason } from './failure.ts';
import { CUT_OFF_ADVICE } from '../../capture/start.ts';
import { checkedSvg } from '../../logo.ts';
import { sniff } from '../pixels/decode.ts';
import { cleanSvg } from '../pixels/svg.ts';

/**
 * Turns a finished capture (its `brand.json`, and `site.json` where the capture wrote one) into the
 * `Extract` every source ends in. The files it names (font files, logos, the favicon, pictures)
 * are copied from the capture's folder into the source's folder, so `SeenLogo.file` and the rest
 * resolve under `/sources/<id>/...` like those of any other source, and removing the capture's
 * folder later does not break the source.
 */

export type CaptureFiles = {
	/** The capture's folder (`captures/<id>/`), where `brand.json` and its files are. */
	captureDir: string;
	/** The source's folder, where the copies go. */
	sourceDir: string;
	/** The most text the extract carries. */
	maxText: number;
};

/** The folders this reader writes in a source's folder; cleared before each reading. */
const OWN_FOLDERS = ['fonts', 'logos', 'images', 'assets'];

const SAFE = /^[a-z0-9_][a-z0-9._-]*$/i;

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const percent = (share: number) => `${(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%`;
const dedupe = (items: string[]) => [...new Set(items.map((item) => item.trim()).filter(Boolean))];
const timesSeen = (evidence: Evidence[]) => evidence.reduce((sum, item) => sum + (item.count ?? 1), 0);

const host = (url: string) => {
	try {
		return new URL(url).host.replace(/^www\./, '');
	} catch {
		return url;
	}
};

const pathOf = (url: string) => {
	try {
		return new URL(url).pathname;
	} catch {
		return url;
	}
};

/** The width and height of a PNG, GIF or JPEG, from its header. */
export function imageSize(bytes: Buffer): { width: number; height: number } | undefined {
	if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
	if (bytes.length > 10 && bytes.toString('latin1', 0, 3) === 'GIF') return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
	if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
		let at = 2;
		while (at + 9 < bytes.length) {
			if (bytes[at] !== 0xff) return undefined;
			const marker = bytes[at + 1];
			const length = bytes.readUInt16BE(at + 2);
			// Start-of-frame markers carry the size; 0xc4, 0xc8 and 0xcc share the range but do not.
			if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
				return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
			at += 2 + length;
		}
	}
	return undefined;
}

/** The size an SVG declares, from `width` and `height` or else its `viewBox`. */
export function svgSize(svg: string): { width: number; height: number } | undefined {
	const root = svg.match(/<svg\b[^>]*>/i)?.[0] ?? '';
	const attr = (name: string) => Number(root.match(new RegExp(`\\s${name}\\s*=\\s*["']?([\\d.]+)(px)?["'\\s>]`, 'i'))?.[1]);
	const width = attr('width');
	const height = attr('height');
	if (width > 0 && height > 0) return { width: Math.round(width), height: Math.round(height) };
	const box = root.match(/viewBox\s*=\s*["']([^"']+)["']/i)?.[1].trim().split(/[\s,]+/).map(Number);
	if (box?.length === 4 && box[2] > 0 && box[3] > 0) return { width: Math.round(box[2]), height: Math.round(box[3]) };
	return undefined;
}

/** An SVG as a file an `<img>` can show: an inline SVG taken out of a page has no namespace. */
const standalone = (svg: string) =>
	/<svg\b[^>]*\sxmlns\s*=/i.test(svg) ? svg : svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');

/** What a copied file must be. */
type Expected = 'picture' | 'font';

/** An SVG that passes the rules every logo here keeps to, cleaned; `undefined` if it cannot. */
function cleanedSvg(svg: string): string | undefined {
	try {
		return checkedSvg(cleanSvg(svg).svg, 'logo');
	} catch {
		return undefined;
	}
}

const FONT_MAGIC = ['wOFF', 'wOF2', 'OTTO', 'true', 'ttcf'];

/**
 * The bytes to store for a file of the capture, if they are what `what` says and agree with the
 * name's extension about being an SVG; `undefined` if not.
 */
export function checkedFile(bytes: Buffer, what: Expected, name: string): Buffer | undefined {
	const svgName = /\.svg$/i.test(name);
	if (what === 'font') {
		const head = bytes.toString('latin1', 0, 4);
		return FONT_MAGIC.includes(head) || (bytes.length > 4 && bytes.readUInt32BE(0) === 0x00010000) ? bytes : undefined;
	}
	if (bytes.length > 6 && bytes.readUInt32BE(0) === 0x00000100) return svgName ? undefined : bytes;
	const kind = sniff(bytes);
	if ('problem' in kind) return undefined;
	if (kind.format === 'svg') {
		if (!svgName) return undefined;
		const clean = cleanedSvg(bytes.toString('utf8'));
		return clean ? Buffer.from(clean) : undefined;
	}
	return svgName ? undefined : bytes;
}

/**
 * A line of what the capture skipped ("/about on the site (page.goto: net::ERR_…)") as what it
 * was and why, in plain words; whether it is the guideline site.
 */
export function skippedLine(line: string): { what: string; reason: string; guideline: boolean } {
	const open = line.indexOf(' (');
	const what = (open > 0 ? line.slice(0, open) : line).trim();
	const raw = open > 0 ? line.slice(open + 2).replace(/\)\s*$/, '') : '';
	// The advice that goes with a cut connection is about the start address; one page of many gets the reason alone.
	return { what, reason: plainReason(raw, 'it could not be opened').replace(`. ${CUT_OFF_ADVICE}`, ''), guideline: /^the guideline site\b/i.test(what) };
}

export function buildExtract(brand: Brand, files: CaptureFiles): Extract {
	const site = readSiteFacts(files.captureDir);
	for (const folder of OWN_FOLDERS) fs.rmSync(path.join(files.sourceDir, folder), { recursive: true, force: true });
	const notes: string[] = [];
	const missing: string[] = [];

	const refused: string[] = [];

	/**
	 * Copies a file of the capture into the source's folder, under the same relative path, if its
	 * bytes are what it is said to be: a picture (PNG, JPEG, WebP, GIF, AVIF, ICO, or an SVG that
	 * passes the logo check, stored cleaned) or a font file. A capture can be led to save anything
	 * under such a name, and logos and pictures are public on a signed-off brand.
	 */
	const copy = (relative: string | null | undefined, to = relative, what: Expected = 'picture'): string | undefined => {
		if (!relative || !to) return undefined;
		const from = relative.split('/');
		const into = to.split('/');
		if (![...from, ...into].every((segment) => SAFE.test(segment) && !segment.includes('..'))) return undefined;
		const source = path.join(files.captureDir, ...from);
		if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
			missing.push(relative);
			return undefined;
		}
		const checked = checkedFile(fs.readFileSync(source), what, into[into.length - 1]);
		if (!checked) {
			refused.push(relative);
			return undefined;
		}
		const target = path.join(files.sourceDir, ...into);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, checked);
		return into.join('/');
	};

	// ---- facts
	const homeTitle = site?.pages[0]?.title ?? brand.meta.pages[0]?.title ?? '';
	const headlines = dedupe(brand.copy.headlines.map((entry) => entry.value));
	let name = site?.name ?? brand.meta.name;
	if (!site) {
		// A capture made before the name was fixed: name it again from what it kept.
		const derived = brandName({
			logoLabels: brand.logos.flatMap((logo) => (logo.value.svg ? [logoLabel(logo.value.svg) ?? ''] : [])),
			logoTexts: brand.logos.flatMap((logo) => (logo.value.svg ? [logoText(logo.value.svg) ?? ''] : [])),
			titles: brand.meta.pages.map((page) => page.title),
			host: host(brand.meta.url),
			claude: readByModel(brand.meta.analysis) ? brand.meta.name : undefined
		});
		if (!name || looksLikeTagline(name) || derived.from === 'logo' || derived.from === 'page titles') name = derived.name;
	}
	const tagline = site?.tagline ?? taglineOf(homeTitle, name, headlines);
	const homeBody = brand.copy.body.find((entry) => entry.evidence[0]?.page === brand.meta.url && entry.value.length >= 40)?.value;
	const description = site?.description?.trim() || (homeBody && homeBody.length <= 320 ? homeBody : undefined);
	const handles = site?.handles?.length ? site.handles : undefined;

	// ---- colours: one entry per hex, the most-seen first, declared-only ones after
	const colors: SeenColor[] = [];
	for (const entry of brand.colors) {
		const hex = entry.value.hex.toLowerCase();
		if (!/^#[0-9a-f]{6}$/.test(hex) || colors.some((color) => color.hex === hex)) continue;
		const where = [
			entry.role,
			entry.value.share > 0 ? `${percent(entry.value.share)} of the screen` : '',
			entry.source === 'declared' ? 'named in the guidelines, not seen on the site' : entry.source === 'both' ? 'on the site and in the guidelines' : ''
		]
			.filter(Boolean)
			.join(', ');
		const named = entry.value.name ? `${entry.value.name}${entry.value.group ? ` (${entry.value.group})` : ''}` : undefined;
		colors.push({ hex, share: entry.value.share, where, ...(named ? { name: named } : {}) });
	}

	// ---- typefaces, with their files
	const fonts: SeenFont[] = brand.typography.families.map((entry) => {
		const value = entry.value;
		const copied = dedupe(value.files.map((face) => face.file)).map((file) => ({ file, copy: copy(file, file, 'font') }));
		const regular = value.files.find((face) => face.weight === '400' && face.style === 'normal') ?? value.files[0];
		const file = copied.find((item) => item.file === regular?.file)?.copy ?? copied.find((item) => item.copy)?.copy;
		const mono = /mono|code|courier/i.test(value.family) || /code|mono/i.test(value.usage);
		const role: SeenFont['role'] = mono ? 'mono' : entry.role === 'display' || /head|display/i.test(value.usage) ? 'heading' : 'body';
		if (!value.files.length) notes.push(`No font file of ${value.family} could be kept: it may be a system font, or served in a way the capture cannot save. Upload the font files if you have them.`);
		const where = [value.usage, entry.source === 'declared' ? 'named in the guidelines' : value.share > 0 ? `${percent(value.share)} of the text` : '']
			.filter(Boolean)
			.join(', ');
		const share = Number.isFinite(value.share) && value.share > 0 ? Math.min(1, value.share) : undefined;
		return { family: value.family, weights: [...value.weights].sort((a, b) => a - b), where, role, ...(share ? { share } : {}), ...(file ? { file } : {}) };
	});

	// ---- logos and the favicon
	const logos: SeenLogo[] = [];
	brand.logos.forEach((entry, i) => {
		const value = entry.value;
		const kind: SeenLogo['kind'] = value.kind ?? 'unknown';
		if (value.svg) {
			const svg = cleanedSvg(standalone(value.svg));
			if (!svg) {
				refused.push(`logo ${i + 1}`);
				return;
			}
			const file = `logos/logo-${i + 1}.svg`;
			fs.mkdirSync(path.join(files.sourceDir, 'logos'), { recursive: true });
			fs.writeFileSync(path.join(files.sourceDir, file), svg);
			logos.push({ file, kind, format: 'svg', ...svgSize(svg), ...(value.onDark !== undefined ? { onDark: value.onDark } : {}) });
		} else if (value.file) {
			const file = copy(value.file, `logos/logo-${i + 1}${path.extname(value.file).toLowerCase()}`);
			if (!file) return;
			const size = imageSize(fs.readFileSync(path.join(files.sourceDir, file)));
			logos.push({ file, kind, format: file.endsWith('.svg') ? 'svg' : 'raster', ...size, ...(value.onDark !== undefined ? { onDark: value.onDark } : {}) });
		}
	});
	const favicon = brand.assets.favicon ? copy(brand.assets.favicon, `logos/favicon${path.extname(brand.assets.favicon).toLowerCase()}`) : undefined;
	if (favicon) {
		const bytes = fs.readFileSync(path.join(files.sourceDir, favicon));
		const size = favicon.endsWith('.svg') ? svgSize(bytes.toString('utf8')) : imageSize(bytes);
		logos.push({ file: favicon, kind: 'favicon', format: favicon.endsWith('.svg') ? 'svg' : 'raster', ...size });
	}

	// ---- pictures
	const images: SeenImage[] = brand.assets.images.flatMap((entry) => {
		const file = copy(entry.value.file);
		if (!file) return [];
		const page = entry.evidence[0]?.page;
		return [{ file, width: entry.value.width, height: entry.value.height, ...(entry.value.alt ? { alt: entry.value.alt } : {}), ...(page ? { where: `${pathOf(page)}, ${entry.evidence[0].where}` } : {}) }];
	});

	// ---- copy and text
	const copyLines = {
		headlines: headlines.slice(0, 30),
		body: dedupe(brand.copy.body.map((entry) => entry.value)).slice(0, 30),
		buttons: dedupe([...brand.copy.buttons.map((entry) => entry.value), ...brand.components.buttons.map((entry) => entry.value.text)]).slice(0, 20)
	};
	const rules = brand.guidelineRules ?? [];
	const pageText = site?.pages.length
		? site.pages
				.filter((page, i, all) => all.findIndex((other) => other.url === page.url) === i && page.text.trim())
				.map((page) => `# ${page.title || pathOf(page.url)} (${pathOf(page.url)}${page.kind === 'guideline' ? ', guidelines' : ''})\n${page.text.trim()}`)
		: [[...copyLines.headlines, ...copyLines.body].join('\n')];
	const parts = [...pageText, ...(rules.length ? [`# Rules stated in the guidelines\n${rules.map((rule) => `- ${rule.text}`).join('\n')}`] : [])];
	const whole = parts.join('\n\n').trim();
	const text = whole.slice(0, files.maxText);
	if (whole.length > files.maxText) notes.push(`The pages hold more words than are kept: only the first ${files.maxText.toLocaleString('en')} characters are in this extract.`);

	// ---- shape and motion, most seen first
	const byCount = <T>(entries: Entry<T>[]) => [...entries].sort((a, b) => timesSeen(b.evidence) - timesSeen(a.evidence));
	const radii = [...new Set(byCount(brand.shape.radii).map((entry) => entry.value.px))];
	for (const extra of [brand.components.card?.value.radius, ...brand.components.buttons.map((entry) => entry.value.radius)])
		if (extra !== undefined && extra !== null && !radii.includes(extra)) radii.push(extra);
	const shadows = dedupe([
		...byCount(brand.shape.shadows).map((entry) => entry.value),
		...[brand.components.card?.value.shadow, ...brand.components.buttons.map((entry) => entry.value.shadow)].filter((shadow): shadow is string => !!shadow && shadow !== 'none')
	]);
	// How the interface answers first; how things appear (entrances, reveals on scroll) last.
	const appears = (entry: Entry<unknown>) => (entry.role === 'entrance' || entry.role === 'reveal' ? 1 : 0);
	const durations = [
		...new Set(byCount(brand.motion.durations).sort((a, b) => appears(a) - appears(b)).flatMap((entry) => {
			const ms = entry.value.ms ?? (/^[\d.]+ms$/.test(entry.value.value) ? parseFloat(entry.value.value) : /^[\d.]+s$/.test(entry.value.value) ? parseFloat(entry.value.value) * 1000 : NaN);
			return Number.isFinite(ms) ? [Math.round(ms)] : [];
		}))
	];
	const easings = dedupe(byCount(brand.motion.easings).map((entry) => entry.value.value));

	// ---- what the capture skipped
	const guidePages = brand.meta.pages.filter((page) => page.kind === 'guideline');
	const sitePages = brand.meta.pages.filter((page) => page.kind === 'site');
	if (!readByModel(brand.meta.analysis))
		notes.push(
			`The capture did not describe the voice and imagery: ${brand.meta.analysis.note === NOTE_NO_KEY || brand.meta.analysis.note === OLD_NOTE_NO_KEY ? 'this server has no model key' : 'the model could not read them'}. The words of the pages are kept here, so they can be read when the brand is adopted.`
		);
	// The capture's own lines carry the browser's raw error in brackets; each becomes one plain sentence here.
	const skipped = (site?.skipped ?? []).map(skippedLine);
	const guideSkip = skipped.find((line) => line.guideline);
	if (brand.meta.guidelineUrl && !guidePages.length)
		notes.push(`The guideline site (${host(brand.meta.guidelineUrl)}) could not be opened${guideSkip ? `: ${guideSkip.reason}` : ''}; only the website was read.`);
	else if (brand.meta.guidelineUrl) {
		const declared = brand.colors.some((entry) => entry.source !== 'observed') || brand.typography.families.some((entry) => entry.source !== 'observed') || rules.length > 0;
		if (!declared) notes.push('The guideline pages were read, but no colours, typefaces or rules were found declared there in a form the capture understands. What is here was measured on the site.');
	} else notes.push('No guideline site was given, so everything here is as measured on the website, not as the brand declares it.');
	if (!brand.logos.length) notes.push('No logo was found in the header of the homepage. Upload the logo as a file.');
	else if (!logos.some((logo) => logo.format === 'svg' && logo.kind !== 'favicon')) notes.push('The logo on the site is a picture, not a vector. Upload the SVG of the logo to use it at every size.');
	if (!images.length) notes.push('No large pictures were found on the pages read.');
	if (brand.conflicts.length)
		notes.push(`${plural(brand.conflicts.length, 'question')} where the site disagrees with itself or with its guidelines, listed on the capture board: ${brand.conflicts.map((conflict) => conflict.question).slice(0, 3).join(' ')}`);
	if (site?.readInstead) notes.push(`${host(site.readInstead.given)} closed the connection, so ${host(site.readInstead.read)} was read instead.`);
	for (const line of skipped) if (!line.guideline || guidePages.length) notes.push(`Not read: ${line.what}, because ${line.reason}.`);
	if (refused.length)
		notes.push(`${plural(refused.length, 'file')} of the capture left out, because ${refused.length === 1 ? 'it is' : 'they are'} not the picture or font file ${refused.length === 1 ? 'it claims' : 'they claim'} to be: ${refused.slice(0, 4).join(', ')}.`);
	if (missing.length) notes.push(`${plural(missing.length, 'file')} of the capture could not be found any more: ${missing.slice(0, 4).join(', ')}.`);

	const families = fonts.map((font) => font.family);
	const summary =
		`${host(brand.meta.url)}${guidePages.length ? ' and its guidelines' : ''}: ${plural(sitePages.length + guidePages.length, 'page')} read; ` +
		[
			plural(colors.length, 'colour'),
			families.length ? `${plural(families.length, 'typeface')} (${families.join(', ')})` : 'no typeface',
			logos.filter((logo) => logo.kind !== 'favicon').length ? plural(logos.filter((logo) => logo.kind !== 'favicon').length, 'logo') : 'no logo',
			plural(images.length, 'picture')
		].join(', ') +
		'.';

	return {
		summary,
		...(text ? { text } : {}),
		facts: { name, ...(tagline ? { tagline } : {}), ...(description ? { description } : {}), ...(handles ? { handles } : {}) },
		...(colors.length ? { colors } : {}),
		...(fonts.length ? { fonts } : {}),
		...(logos.length ? { logos } : {}),
		...(images.length ? { images } : {}),
		copy: copyLines,
		...(radii.length ? { radii } : {}),
		...(shadows.length ? { shadows } : {}),
		...(durations.length || easings.length ? { motion: { durations, easings } } : {}),
		notes
	};
}

