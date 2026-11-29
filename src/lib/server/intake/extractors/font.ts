import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliDecompress, inflate } from 'node:zlib';
import type { Extract, SeenFont } from '#lib/intake.ts';
import type { Extractor } from '../extract.ts';

/**
 * An uploaded font file (TTF, OTF, WOFF, WOFF2, or a TTC collection): the family, weight and style
 * it says it is in its own name table, whether it is a variable font and which weights it spans,
 * whether it is monospaced, and the licence and copyright text it carries. Only the few tables
 * that say this are read; the glyphs are never touched, so WOFF2's transformed tables do not matter.
 */

const unbrotli = promisify(brotliDecompress);
const unzlib = promisify(inflate);

/**
 * The most bytes a compressed font table may unpack to. A font's tables are its own declared
 * lengths; a file of a few hundred bytes can otherwise unpack to gigabytes (a "zip bomb") and take
 * the whole server down with it.
 */
export const MAX_UNPACKED = 32 * 1024 * 1024;

const BOMB = 'it unpacks to far more than it says it holds, so it is not read (a damaged or hostile file)';

/** Unpacks at most `cap` bytes, or throws with a sentence for the person. */
async function unpacked(kind: 'zlib' | 'brotli', stored: Uint8Array, declared: number): Promise<Uint8Array> {
	const maxOutputLength = Math.max(1, Math.min(declared, MAX_UNPACKED));
	try {
		const out = new Uint8Array(await (kind === 'zlib' ? unzlib(stored, { maxOutputLength }) : unbrotli(stored, { maxOutputLength })));
		return out;
	} catch (e) {
		if (e instanceof RangeError || (e as { code?: string })?.code === 'ERR_BUFFER_TOO_LARGE') throw new Error(BOMB);
		throw new Error('its compressed tables are damaged');
	}
}

/** One face as its file describes it. */
export type FontInfo = {
	family: string;
	/** The style name the file gives, for example "Bold Italic" or "Regular". */
	subfamily: string;
	fullName?: string;
	/** The weight of a static face, or the default of a variable one (100 to 900). */
	weight: number;
	italic: boolean;
	monospace: boolean;
	/** Present for a variable font: every axis with its range, the weight axis first if it has one. */
	axes?: { tag: string; min: number; default: number; max: number }[];
	copyright?: string;
	license?: string;
	licenseUrl?: string;
	designer?: string;
	version?: string;
};

export type FontFile = { format: 'TrueType' | 'OpenType (CFF)' | 'WOFF' | 'WOFF2' | 'TrueType collection'; faces: FontInfo[] };

type Tables = Map<string, Uint8Array>;

/** The tables this reader looks at; nothing else is decompressed. */
const WANTED = ['name', 'OS/2', 'head', 'post', 'fvar'];

const tagAt = (data: DataView, at: number) => String.fromCharCode(data.getUint8(at), data.getUint8(at + 1), data.getUint8(at + 2), data.getUint8(at + 3));

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function need(bytes: Uint8Array, length: number) {
	if (bytes.byteLength < length) throw new Error('the file ends early: it is cut off or damaged');
}

/** The tables of a plain TrueType or OpenType font that starts `at` bytes into the file. */
function sfntTables(bytes: Uint8Array, at = 0): Tables {
	const data = view(bytes);
	need(bytes, at + 12);
	const count = data.getUint16(at + 4);
	need(bytes, at + 12 + count * 16);
	const tables: Tables = new Map();
	for (let i = 0; i < count; i++) {
		const record = at + 12 + i * 16;
		const tag = tagAt(data, record);
		if (!WANTED.includes(tag)) continue;
		const offset = data.getUint32(record + 8);
		const length = data.getUint32(record + 12);
		need(bytes, offset + length);
		tables.set(tag, bytes.subarray(offset, offset + length));
	}
	return tables;
}

async function woffTables(bytes: Uint8Array): Promise<Tables> {
	const data = view(bytes);
	need(bytes, 44);
	const count = data.getUint16(12);
	need(bytes, 44 + count * 20);
	const tables: Tables = new Map();
	for (let i = 0; i < count; i++) {
		const record = 44 + i * 20;
		const tag = tagAt(data, record);
		if (!WANTED.includes(tag)) continue;
		const offset = data.getUint32(record + 4);
		const compressed = data.getUint32(record + 8);
		const original = data.getUint32(record + 12);
		need(bytes, offset + compressed);
		const stored = bytes.subarray(offset, offset + compressed);
		tables.set(tag, compressed < original ? await unpacked('zlib', stored, original) : stored);
	}
	return tables;
}

/** WOFF2's table tags by their index in the format's list of known tags. */
const WOFF2_TAGS = (
	'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
)
	.match(/.{4}\s?/g)!
	.map((tag) => tag.slice(0, 4));

/** WOFF2's variable-length number: seven bits per byte, the high bit says another byte follows. */
function base128(bytes: Uint8Array, at: { i: number }): number {
	let value = 0;
	for (let n = 0; n < 5; n++) {
		const byte = bytes[at.i++];
		if (byte === undefined) throw new Error('the file ends early: it is cut off or damaged');
		if (n === 0 && byte === 0x80) throw new Error('its table directory is damaged');
		value = value * 128 + (byte & 0x7f);
		if (!(byte & 0x80)) return value;
	}
	throw new Error('its table directory is damaged');
}

async function woff2Tables(bytes: Uint8Array): Promise<Tables> {
	const data = view(bytes);
	need(bytes, 48);
	if (tagAt(data, 4) === 'ttcf') throw new Error('it is a WOFF2 font collection, which is not read here; upload the single font files instead');
	const count = data.getUint16(12);
	const compressedSize = data.getUint32(20);
	const at = { i: 48 };
	const entries: { tag: string; length: number }[] = [];
	for (let n = 0; n < count; n++) {
		const flags = bytes[at.i++];
		let tag = WOFF2_TAGS[flags & 0x3f];
		if ((flags & 0x3f) === 63) {
			need(bytes, at.i + 4);
			tag = tagAt(data, at.i);
			at.i += 4;
		}
		const version = flags >> 6;
		const original = base128(bytes, at);
		// glyf and loca are transformed unless their version is 3; every other table only if its version is not 0.
		const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
		const length = transformed ? base128(bytes, at) : original;
		entries.push({ tag, length });
	}
	need(bytes, at.i + compressedSize);
	const declared = entries.reduce((sum, entry) => sum + entry.length, 0);
	const stream = await unpacked('brotli', bytes.subarray(at.i, at.i + compressedSize), declared);
	const tables: Tables = new Map();
	let offset = 0;
	for (const { tag, length } of entries) {
		if (WANTED.includes(tag)) {
			if (offset + length > stream.byteLength) throw new Error('its compressed tables are shorter than its directory says');
			tables.set(tag, stream.subarray(offset, offset + length));
		}
		offset += length;
	}
	return tables;
}

/** The strings of the name table, by name id, preferring Windows English, then any Unicode, then Mac. */
function names(table: Uint8Array | undefined): Map<number, string> {
	const found = new Map<number, { text: string; rank: number }>();
	if (!table || table.byteLength < 6) return new Map();
	const data = view(table);
	const count = data.getUint16(2);
	const strings = data.getUint16(4);
	for (let i = 0; i < count; i++) {
		const record = 6 + i * 12;
		if (record + 12 > table.byteLength) break;
		const [platform, encoding, language, id, length, offset] = [0, 2, 4, 6, 8, 10].map((field) => data.getUint16(record + field));
		const start = strings + offset;
		if (start + length > table.byteLength) continue;
		const raw = table.subarray(start, start + length);
		let text: string;
		let rank: number;
		if (platform === 3 || platform === 0) {
			if (platform === 3 && encoding !== 1 && encoding !== 10 && encoding !== 0) continue;
			text = new TextDecoder('utf-16be').decode(raw);
			rank = platform === 3 && language === 0x409 ? 0 : platform === 3 ? 2 : 1;
		} else if (platform === 1 && encoding === 0) {
			text = new TextDecoder('macintosh').decode(raw);
			rank = language === 0 ? 3 : 4;
		} else continue;
		text = text.replace(/\0/g, '').trim();
		const before = found.get(id);
		if (text && (!before || rank < before.rank)) found.set(id, { text, rank });
	}
	return new Map([...found].map(([id, { text }]) => [id, text]));
}

const STYLE_WEIGHTS: [RegExp, number][] = [
	[/thin|hairline/i, 100],
	[/extra\s*light|ultra\s*light/i, 200],
	[/semi\s*bold|demi\s*bold/i, 600],
	[/extra\s*bold|ultra\s*bold/i, 800],
	[/black|heavy/i, 900],
	[/light/i, 300],
	[/medium/i, 500],
	[/bold/i, 700]
];

/** What the tables say about one face. */
function describe(tables: Tables): FontInfo {
	const name = names(tables.get('name'));
	// Google's instanced files name the optical size they were cut at ("DM Sans 9pt"); the family is the rest.
	const family = (name.get(16) ?? name.get(1))?.replace(/\s+\d+(?:\.\d+)?\s?pt$/i, '');
	if (!family) throw new Error('it has no family name in its name table, so it is not a usable font');
	const subfamily = name.get(17) ?? name.get(2) ?? 'Regular';

	const os2 = tables.get('OS/2');
	const head = tables.get('head');
	const post = tables.get('post');
	let weight = os2 && os2.byteLength >= 6 ? view(os2).getUint16(4) : 0;
	// Some old fonts give the weight as 1 to 9.
	if (weight > 0 && weight < 10) weight *= 100;
	if (!weight || weight > 1000) weight = STYLE_WEIGHTS.find(([pattern]) => pattern.test(subfamily))?.[1] ?? 400;
	const italic =
		(os2 && os2.byteLength >= 64 ? (view(os2).getUint16(62) & 0x201) !== 0 : false) ||
		(head && head.byteLength >= 46 ? (view(head).getUint16(44) & 0x2) !== 0 : false) ||
		/italic|oblique/i.test(subfamily);
	const monospace = (post && post.byteLength >= 16 ? view(post).getUint32(12) !== 0 : false) || /\bmono|code\b/i.test(family);

	let axes: FontInfo['axes'];
	const fvar = tables.get('fvar');
	if (fvar && fvar.byteLength >= 16) {
		const data = view(fvar);
		const offset = data.getUint16(4);
		const count = data.getUint16(8);
		const size = data.getUint16(10);
		axes = [];
		for (let i = 0; i < count; i++) {
			const at = offset + i * size;
			if (at + 20 > fvar.byteLength) break;
			const fixed = (from: number) => Math.round((data.getInt32(from) / 65536) * 100) / 100;
			axes.push({ tag: tagAt(data, at), min: fixed(at + 4), default: fixed(at + 8), max: fixed(at + 12) });
		}
		axes.sort((a, b) => Number(b.tag === 'wght') - Number(a.tag === 'wght'));
		if (!axes.length) axes = undefined;
	}
	const wght = axes?.find((axis) => axis.tag === 'wght');
	if (wght) weight = Math.round(wght.default);

	return {
		family,
		subfamily,
		fullName: name.get(4),
		weight,
		italic: italic || !!axes?.some((axis) => axis.tag === 'ital' && axis.default >= 1),
		monospace,
		axes,
		copyright: name.get(0),
		license: name.get(13),
		licenseUrl: name.get(14),
		designer: name.get(9),
		version: name.get(5)
	};
}

/** Reads the faces of a font file. Throws with a plain reason when the bytes are not a font. */
export async function parseFont(bytes: Uint8Array): Promise<FontFile> {
	if (bytes.byteLength < 12) throw new Error('it is too short to be a font file');
	const signature = tagAt(view(bytes), 0);
	if (signature === 'wOFF') return { format: 'WOFF', faces: [describe(await woffTables(bytes))] };
	if (signature === 'wOF2') return { format: 'WOFF2', faces: [describe(await woff2Tables(bytes))] };
	if (signature === 'ttcf') {
		const data = view(bytes);
		const count = data.getUint32(8);
		need(bytes, 12 + count * 4);
		const faces = Array.from({ length: Math.min(count, 64) }, (_, i) => describe(sfntTables(bytes, data.getUint32(12 + i * 4))));
		return { format: 'TrueType collection', faces };
	}
	if (signature === 'OTTO') return { format: 'OpenType (CFF)', faces: [describe(sfntTables(bytes))] };
	if (signature === 'true' || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0))
		return { format: 'TrueType', faces: [describe(sfntTables(bytes))] };
	if (signature === '%PDF') throw new Error('it is a PDF, not a font. Upload it as a PDF source instead');
	if (/^(<svg|<\?xm|\x89PNG|GIF8|RIFF)/.test(signature) || (bytes[0] === 0xff && bytes[1] === 0xd8))
		throw new Error('it is a picture, not a font. Upload it as an image or a logo instead');
	throw new Error('it is not a TTF, OTF, WOFF or WOFF2 font, or the file is damaged');
}

/** The weights a face covers: its own, or for a variable font the hundreds its weight axis spans. */
export function weightsOf(face: FontInfo): number[] {
	const wght = face.axes?.find((axis) => axis.tag === 'wght');
	if (!wght) return [face.weight];
	const weights = new Set<number>([Math.round(wght.min)]);
	for (let w = Math.ceil(wght.min / 100) * 100; w <= wght.max; w += 100) weights.add(w);
	weights.add(Math.round(wght.max));
	return [...weights].sort((a, b) => a - b);
}

/** The usual name of a licence the text describes, or undefined for one of its own. */
export function licenseName(face: FontInfo): string | undefined {
	const text = `${face.license ?? ''} ${face.licenseUrl ?? ''}`;
	if (/open font licen[cs]e|\bOFL\b|scripts\.sil\.org|openfontlicense/i.test(text)) return 'SIL Open Font License';
	if (/apache/i.test(text)) return 'Apache License';
	if (/ubuntu font licen[cs]e/i.test(text)) return 'Ubuntu Font Licence';
	if (/GNU|GPL/.test(text)) return 'GNU General Public License';
	if (/creative\s*commons|creativecommons/i.test(text)) return 'Creative Commons licence';
	return undefined;
}

const styleWords = (face: FontInfo) => {
	const wght = face.axes?.find((axis) => axis.tag === 'wght');
	const weight = wght ? `weights ${Math.round(wght.min)} to ${Math.round(wght.max)}` : `weight ${face.weight}`;
	const other = face.axes?.filter((axis) => axis.tag !== 'wght').map((axis) => `${axis.tag} ${axis.min} to ${axis.max}`);
	const variable = face.axes ? (wght ? `, variable${other?.length ? ` (also ${other.join(', ')})` : ''}` : `, variable in ${other?.join(', ')}`) : '';
	return `${face.subfamily}, ${weight}${variable}${face.italic && !/italic|oblique/i.test(face.subfamily) ? ', italic' : ''}`;
};

/** The licence as one line: its usual name, its own words (shortened) and its address. */
function licenceNote(face: FontInfo): string | undefined {
	if (!face.license && !face.licenseUrl) return undefined;
	const name = licenseName(face);
	const words = (face.license ?? '').replace(/\s+/g, ' ').trim();
	const text = words.length > 600 ? `${words.slice(0, 600)}…` : words;
	return `Licence${name ? ` (${name})` : ''}: ${[text, face.licenseUrl].filter(Boolean).join(' ')}`;
}

/** The licence for `SeenFont.license`: its usual name if it is a known one, else its own words, shortened. */
function licenceOf(face: FontInfo): string | undefined {
	const words = (face.license ?? '').replace(/\s+/g, ' ').trim();
	return licenseName(face) ?? (words ? (words.length > 200 ? `${words.slice(0, 200)}…` : words) : face.licenseUrl);
}

export const extractor: Extractor = {
	kinds: ['font'],
	async read(source, context): Promise<Extract> {
		if (!source.file) throw new Error(`${source.name} has no file to read.`);
		const bytes = await readFile(path.join(context.dir, source.file.path));
		let font: FontFile;
		try {
			font = await parseFont(bytes);
		} catch (e) {
			throw new Error(`${source.name} cannot be read as a font: ${e instanceof Error ? e.message : String(e)}.`);
		}
		const fonts: SeenFont[] = font.faces.map((face) => ({
			family: face.family,
			weights: weightsOf(face),
			where: `font file ${source.name}: ${styleWords(face)}`,
			file: source.file!.path,
			style: face.italic ? ('italic' as const) : ('normal' as const),
			...(face.monospace ? { role: 'mono' as const } : {}),
			...(licenceOf(face) ? { license: licenceOf(face) } : {})
		}));

		const notes: string[] = [];
		const first = font.faces[0];
		const licence = licenseName(first);
		notes.push(
			licenceNote(first) ?? 'The file carries no licence text. Check the licence with whoever made or sold the font before using it on the web or in apps.'
		);
		if (first.copyright) notes.push(`Copyright: ${first.copyright.replace(/\s+/g, ' ').slice(0, 300)}`);
		if (font.faces.length > 1) notes.push(`The file is a collection of ${font.faces.length} faces; browsers cannot load a collection, so each face is needed as its own file for the web.`);
		if (font.format === 'TrueType' || font.format === 'OpenType (CFF)' || font.format === 'TrueType collection')
			notes.push('For the web a WOFF2 copy of this file loads faster; the font works as it is.');

		const families = [...new Set(font.faces.map((face) => face.family))];
		const what = font.faces.length > 1 ? `${font.faces.length} faces of ${families.join(', ')}` : `${first.family} ${styleWords(first)}`;
		return {
			summary: `A ${font.format} font: ${what}${first.monospace ? ', monospaced' : ''}${licence ? `, under the ${licence}` : first.license ? ', with a licence of its own' : ''}.`,
			fonts,
			notes
		};
	}
};
