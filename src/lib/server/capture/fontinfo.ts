// What a font file says about itself: its weight (OS/2 usWeightClass), whether it is italic and
// whether it is variable. Sites often register every weight as a family of its own at weight 400
// ("FuturaRS20_EL_Bold"), so the name and the @font-face rule cannot be trusted for the weight;
// the file can. Reads TrueType/OpenType, WOFF and WOFF2 without any library.
import { brotliDecompressSync, inflateSync } from 'node:zlib';

export interface FontInfo {
	weight: number;
	italic: boolean;
	variable: boolean;
}

/** The tags WOFF2 names by number, in the order of the specification. */
const KNOWN = 'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
	.match(/.{4}\s?/g)!
	.map((t) => t.slice(0, 4));

/** The most a font's tables may inflate to while its weight is read (a decompression bomb is cut off here). */
export const MAX_TABLES = 32 * 1024 * 1024;

function fromOs2(os2: Buffer | undefined, variable: boolean): FontInfo | null {
	if (!os2 || os2.length < 64) return null;
	const weight = os2.readUInt16BE(4);
	const italic = (os2.readUInt16BE(62) & 1) === 1;
	return weight >= 1 && weight <= 1000 ? { weight, italic, variable } : null;
}

function sfnt(buf: Buffer): FontInfo | null {
	const n = buf.readUInt16BE(4);
	let os2: Buffer | undefined;
	let variable = false;
	for (let i = 0; i < n; i++) {
		const at = 12 + i * 16;
		if (at + 16 > buf.length) return null;
		const tag = buf.toString('latin1', at, at + 4);
		const offset = buf.readUInt32BE(at + 8);
		const length = buf.readUInt32BE(at + 12);
		if (tag === 'fvar') variable = true;
		if (tag === 'OS/2') os2 = buf.subarray(offset, offset + length);
	}
	return fromOs2(os2, variable);
}

function woff1(buf: Buffer): FontInfo | null {
	const n = buf.readUInt16BE(12);
	let os2: Buffer | undefined;
	let variable = false;
	for (let i = 0; i < n; i++) {
		const at = 44 + i * 20;
		if (at + 20 > buf.length) return null;
		const tag = buf.toString('latin1', at, at + 4);
		const offset = buf.readUInt32BE(at + 4);
		const comp = buf.readUInt32BE(at + 8);
		const orig = buf.readUInt32BE(at + 12);
		if (tag === 'fvar') variable = true;
		if (tag === 'OS/2') {
			const raw = buf.subarray(offset, offset + comp);
			// Never more than the table says it is (and never more than MAX_TABLES): a hostile font can
			// be a few hundred bytes that inflate to gigabytes. One byte more than declared is allowed
			// out so that an overflow shows; then (or on a throw) the weight is unknown.
			if (orig > MAX_TABLES) return null;
			os2 = comp < orig ? inflateSync(raw, { maxOutputLength: orig + 1 }) : raw;
			if (os2.length !== orig) return null;
		}
	}
	return fromOs2(os2, variable);
}

function base128(buf: Buffer, at: { i: number }): number {
	let value = 0;
	for (let k = 0; k < 5; k++) {
		const byte = buf[at.i++];
		value = value * 128 + (byte & 0x7f);
		if (!(byte & 0x80)) return value;
	}
	throw new Error('bad UIntBase128');
}

function woff2(buf: Buffer): FontInfo | null {
	if (buf.toString('latin1', 4, 8) === 'ttcf') return null; // a collection: not worth the trouble
	const n = buf.readUInt16BE(12);
	const compressed = buf.readUInt32BE(20);
	const at = { i: 48 };
	const tables: { tag: string; length: number }[] = [];
	for (let k = 0; k < n; k++) {
		const flags = buf[at.i++];
		let tag = KNOWN[flags & 0x3f];
		if ((flags & 0x3f) === 63) {
			tag = buf.toString('latin1', at.i, at.i + 4);
			at.i += 4;
		}
		const version = (flags >> 6) & 3;
		const orig = base128(buf, at);
		const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
		const length = transformed ? base128(buf, at) : orig;
		tables.push({ tag, length });
	}
	// Never more than the tables say they are, and never more than MAX_TABLES (see woff1).
	const total = tables.reduce((sum, t) => sum + t.length, 0);
	if (!total || total > MAX_TABLES) return null;
	const data = brotliDecompressSync(buf.subarray(at.i, at.i + compressed), { maxOutputLength: total + 1 });
	if (data.length !== total) return null;
	let offset = 0;
	let os2: Buffer | undefined;
	for (const t of tables) {
		if (t.tag === 'OS/2') os2 = data.subarray(offset, offset + t.length);
		offset += t.length;
	}
	return fromOs2(os2, tables.some((t) => t.tag === 'fvar'));
}

/** The weight, italic and variable flags a font file declares, or null if it cannot be read. */
export function fontInfo(buf: Buffer): FontInfo | null {
	try {
		if (buf.length < 64) return null;
		const sig = buf.toString('latin1', 0, 4);
		if (sig === 'wOF2') return woff2(buf);
		if (sig === 'wOFF') return woff1(buf);
		if (sig === 'OTTO' || sig === 'true' || buf.readUInt32BE(0) === 0x00010000) return sfnt(buf);
		return null;
	} catch {
		return null;
	}
}

/** Weight and style words at the end of a family name ("FuturaRS20_EL_Bold", "Brand Sans Light Italic"). */
const WEIGHT_WORDS: [RegExp, number][] = [
	[/^(thin|hairline)$/, 100],
	[/^(extra|ultra)light$/, 200],
	[/^light$/, 300],
	[/^(regular|normal|book|roman)$/, 400],
	[/^medium$/, 500],
	[/^(semi|demi)bold$/, 600],
	[/^bold$/, 700],
	[/^(extra|ultra)bold$/, 800],
	[/^(black|heavy)$/, 900]
];

/**
 * A family name without the weight and style words at its end, and what those words said:
 * "FuturaRS20_el_bold" -> { stem: "FuturaRS20 el", weight: 700 }. Words are split at spaces,
 * underscores and hyphens, and a single word at its last capital ("FuturaBold").
 */
export function familyStem(name: string): { stem: string; key: string; weight?: number; italic?: boolean } {
	let words = name.replace(/["']/g, '').split(/[\s_-]+/).filter(Boolean);
	// "FuturaBold": one word with the weight glued on.
	if (words.length === 1) words = words[0].replace(/([a-z])([A-Z][a-z]+)$/, '$1 $2').split(' ');
	let weight: number | undefined;
	let italic: boolean | undefined;
	// "Extra Light", "Semi Bold": join two words that only make sense together.
	for (;;) {
		const last = words.at(-1)?.toLowerCase() ?? '';
		const pair = words.length >= 2 ? `${words.at(-2)!.toLowerCase()}${last}` : '';
		if (/^(italic|oblique|it)$/.test(last) && words.length > 1) {
			italic = true;
			words.pop();
			continue;
		}
		const pairHit = pair && WEIGHT_WORDS.find(([re]) => re.test(pair));
		if (pairHit && words.length > 2 && weight === undefined) {
			weight = pairHit[1];
			words.splice(-2, 2);
			continue;
		}
		const hit = WEIGHT_WORDS.find(([re]) => re.test(last));
		if (hit && words.length > 1 && weight === undefined) {
			weight = hit[1];
			words.pop();
			continue;
		}
		break;
	}
	// Keep the name as written where nothing was taken off, so "Inter Variable" stays as it is.
	const stem = weight === undefined && italic === undefined ? name.replace(/["']/g, '').trim() : words.join(' ');
	return { stem, key: words.join(' ').toLowerCase(), weight, italic };
}
