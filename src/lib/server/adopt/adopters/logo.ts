import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { SeenLogo, Source } from '#lib/intake.ts';
import { listSources, sourcePath } from '../../intake/sources.ts';
import { checkedSvg } from '../../logo.ts';
import type { Adopter, Evidence, LogoReading } from '../index.ts';

/**
 * The brand's own logo, as checked SVG: an uploaded logo first, then one found on the brand's site
 * or in its documents, then the site's favicon if it is a vector. A raster logo is never adopted
 * (the audit asks for a vector), so a brand with only a PNG gets nothing here.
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

export const adopter: Adopter = {
	area: 'logo',
	async read(evidence): Promise<LogoReading | undefined> {
		const list = await candidates(evidence);
		const rejected: string[] = [];
		for (const candidate of list) {
			let svg: string;
			try {
				svg = checked(await candidate.read());
			} catch (e) {
				rejected.push(`${candidate.what}: ${e instanceof Error ? e.message : String(e)}`);
				continue;
			}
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
						`${candidate.what[0].toUpperCase()}${candidate.what.slice(1)}: ${describeSvg(svg)}.` +
						(others > 0 ? ` ${others} other logo file${others === 1 ? '' : 's'} found.` : '') +
						(rejected.length ? ` Not used: ${rejected.join('; ')}.` : '')
				}
			};
		}
		// Logo files that all failed the checks are worth saying; no vector logo at all is not an error.
		if (rejected.length) throw new Error(`no logo file could be used (${rejected.join('; ')})`);
		return undefined;
	}
};
