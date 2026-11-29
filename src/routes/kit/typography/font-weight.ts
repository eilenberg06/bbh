import { brotliDecompressSync, inflateSync } from 'node:zlib';
import type { FontFace } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';

/**
 * Checks, for the Typography page, that each font file of a face is the cut it is registered as.
 * A file may say "Bold" in the name it was captured under, or carry a weight in its own OS/2 table;
 * registered as regular, it sets all running text bold, and the page must say so rather than show
 * "Loaded" over a specimen that is plainly wrong (Ritter Sport's Futura). Also catches two files
 * registered under the same weight and style, where the browser keeps only one of them.
 */

/** Weight words in font names, most specific first ("ExtraBold" before "Bold"). */
const WEIGHT_WORDS: [RegExp, number][] = [
	[/(?:thin|hairline)/, 100],
	[/(?:extra|ultra)[\s_-]?light/, 200],
	[/(?:semi|demi)[\s_-]?bold/, 600],
	[/(?:extra|ultra)[\s_-]?bold/, 800],
	[/(?:black|heavy)/, 900],
	[/light/, 300],
	[/medium/, 500],
	[/bold/, 700],
	[/(?:regular|book|normal|roman)/, 400]
];

/** The weight a font's name says ("FuturaRS20_EL_Bold" is 700), or undefined if it names none. */
export function weightFromName(name: string): number | undefined {
	const lower = name.toLowerCase();
	return WEIGHT_WORDS.find(([pattern]) => pattern.test(lower))?.[1];
}

const tag = (bytes: Buffer, at: number) => bytes.toString('latin1', at, at + 4);

/** The most a font may unpack to here. This page is public once the brand is signed off, and the files come from outside. */
const MAX_UNPACKED = 32 * 1024 * 1024;

/** The usWeightClass of an sfnt (TrueType or OpenType) table set. */
function sfntWeight(bytes: Buffer): number | undefined {
	const count = bytes.readUInt16BE(4);
	for (let i = 0; i < count; i++) {
		const at = 12 + i * 16;
		if (tag(bytes, at) === 'OS/2') return bytes.readUInt16BE(bytes.readUInt32BE(at + 8) + 4);
	}
	return undefined;
}

/** WOFF 1: a directory of zlib-compressed tables. */
function woffWeight(bytes: Buffer): number | undefined {
	const count = bytes.readUInt16BE(12);
	for (let i = 0; i < count; i++) {
		const at = 44 + i * 20;
		if (tag(bytes, at) !== 'OS/2') continue;
		const offset = bytes.readUInt32BE(at + 4);
		const compressed = bytes.readUInt32BE(at + 8);
		const original = bytes.readUInt32BE(at + 12);
		const slice = bytes.subarray(offset, offset + compressed);
		// Unpacked only to what the table says it holds: a file of a few hundred bytes can claim 96 and hold gigabytes.
		const table = compressed < original ? inflateSync(slice, { maxOutputLength: Math.min(original, MAX_UNPACKED) }) : slice;
		return table.readUInt16BE(4);
	}
	return undefined;
}

/** The tags WOFF 2 knows by number (its specification, table 1), up to the ones that matter here. */
const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

/** WOFF 2: one brotli stream of all tables, laid out in directory order. */
function woff2Weight(bytes: Buffer): number | undefined {
	const count = bytes.readUInt16BE(12);
	let at = 48;
	const base128 = () => {
		let value = 0;
		for (let i = 0; i < 5; i++) {
			const byte = bytes[at++];
			value = value * 128 + (byte & 0x7f);
			if (!(byte & 0x80)) return value;
		}
		throw new Error('bad UIntBase128');
	};
	let offset = 0;
	let found: number | undefined;
	for (let i = 0; i < count; i++) {
		const flags = bytes[at++];
		const known = flags & 0x3f;
		const name = known === 63 ? tag(bytes, (at += 4) - 4) : KNOWN[known];
		const version = flags >> 6;
		const length = base128();
		// glyf and loca are transformed unless version 3; every other table is transformed unless version 0.
		const transformed = name === 'glyf' || name === 'loca' ? version !== 3 : version !== 0;
		const stored = transformed ? base128() : length;
		if (name === 'OS/2') found = offset;
		offset += stored;
	}
	if (found === undefined) return undefined;
	// The stream may unpack to the sum of the tables' declared lengths and no further (see `woffWeight`);
	// a stream that holds more or less than it declares is not read.
	if (offset > MAX_UNPACKED) return undefined;
	const stream = brotliDecompressSync(bytes.subarray(at, at + bytes.readUInt32BE(20)), { maxOutputLength: offset + 1 });
	if (stream.length !== offset) return undefined;
	return stream.readUInt16BE(found + 4);
}

/** The weight a font file declares in its OS/2 table, or undefined if it cannot be read. */
export function declaredWeight(bytes: Buffer): number | undefined {
	try {
		const signature = tag(bytes, 0);
		if (signature === 'wOFF') return woffWeight(bytes);
		if (signature === 'wOF2') return woff2Weight(bytes);
		if (signature === 'OTTO' || bytes.readUInt32BE(0) === 0x00010000 || signature === 'true') return sfntWeight(bytes);
	} catch {
		// A file this cannot read is not judged.
	}
	return undefined;
}

/** The name a source recorded for a captured font file (`fonts/abc.woff` in `website-1`), if any. */
export function capturedName(url: string, sources: Pick<Source, 'id' | 'extract'>[]): string | undefined {
	const match = url.match(/^\/sources\/([^/]+)\/(.+)$/);
	if (!match) return undefined;
	const [, id, file] = match;
	return sources.find((source) => source.id === id)?.extract?.fonts?.find((font) => font.file === file)?.family;
}

/** What is wrong with a face's files, as sentences for its specimen. Empty when nothing is. */
export function faceWarnings(face: FontFace, actual: (url: string) => { weight?: number; name?: string }): string[] {
	const warnings: string[] = [];
	const files = face.files ?? [];
	for (const file of files) {
		const { weight, name } = actual(file.url);
		const registered = Number(file.weight);
		if (weight === undefined || !Number.isFinite(registered) || Math.abs(weight - registered) < 200) continue;
		const cut = weight >= 600 ? 'bold' : 'light';
		const said = name ? `“${name}”` : 'its own metadata';
		warnings.push(
			`The file ${file.url.split('/').pop()} is a ${cut} cut (${weight}, by ${said}) registered as ${registered}: text set in ${face.family} at ${registered} comes out ${cut}.`
		);
	}
	const seen = new Map<string, number>();
	for (const file of files) seen.set(`${file.weight} ${file.style}`, (seen.get(`${file.weight} ${file.style}`) ?? 0) + 1);
	for (const [key, count] of seen)
		if (count > 1) warnings.push(`${count} files are registered as ${key}: the browser uses only one of them for that weight, so the others never show.`);
	return warnings;
}

/** What is wrong with a face's files is the team's to fix: the public reads the specimen without it. */
export const showsFontWarnings = (viewer: string) => viewer !== 'public';
