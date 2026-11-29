// Tests for the font reader. They live here, not beside `extractors/font.ts`, because every file in
// `extractors/` is loaded as a reader by `extract.ts`, a test file included.
import { readdirSync, readFileSync } from 'node:fs';
import { brotliCompressSync, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { licenseName, parseFont, weightsOf } from '../extractors/font.ts';

/** A font made of only the tables the reader looks at, as TrueType, WOFF and WOFF2. */
function nameTable(entries: Record<number, string>): Uint8Array {
	const ids = Object.keys(entries).map(Number);
	const strings = ids.map((id) => Buffer.from(entries[id], 'utf16le').swap16());
	const header = Buffer.alloc(6 + ids.length * 12);
	header.writeUInt16BE(0, 0);
	header.writeUInt16BE(ids.length, 2);
	header.writeUInt16BE(header.length, 4);
	let offset = 0;
	ids.forEach((id, i) => {
		const at = 6 + i * 12;
		header.writeUInt16BE(3, at);
		header.writeUInt16BE(1, at + 2);
		header.writeUInt16BE(0x409, at + 4);
		header.writeUInt16BE(id, at + 6);
		header.writeUInt16BE(strings[i].length, at + 8);
		header.writeUInt16BE(offset, at + 10);
		offset += strings[i].length;
	});
	return Buffer.concat([header, ...strings]);
}

function os2(weight: number, italic: boolean): Uint8Array {
	const table = Buffer.alloc(78);
	table.writeUInt16BE(weight, 4);
	table.writeUInt16BE(italic ? 1 : 0x40, 62);
	return table;
}

function post(fixed: boolean): Uint8Array {
	const table = Buffer.alloc(32);
	table.writeUInt32BE(0x00030000, 0);
	table.writeUInt32BE(fixed ? 1 : 0, 12);
	return table;
}

function fvar(axes: [string, number, number, number][]): Uint8Array {
	const table = Buffer.alloc(16 + axes.length * 20);
	table.writeUInt16BE(1, 0);
	table.writeUInt16BE(16, 4);
	table.writeUInt16BE(2, 6);
	table.writeUInt16BE(axes.length, 8);
	table.writeUInt16BE(20, 10);
	axes.forEach(([tag, min, def, max], i) => {
		const at = 16 + i * 20;
		table.write(tag, at, 'latin1');
		table.writeInt32BE(min * 65536, at + 4);
		table.writeInt32BE(def * 65536, at + 8);
		table.writeInt32BE(max * 65536, at + 12);
	});
	return table;
}

type Table = [string, Uint8Array];

function sfnt(tables: Table[]): Buffer {
	const header = Buffer.alloc(12 + tables.length * 16);
	header.writeUInt32BE(0x00010000, 0);
	header.writeUInt16BE(tables.length, 4);
	let offset = header.length;
	const bodies: Buffer[] = [];
	tables.forEach(([tag, data], i) => {
		const at = 12 + i * 16;
		header.write(tag, at, 'latin1');
		header.writeUInt32BE(offset, at + 8);
		header.writeUInt32BE(data.length, at + 12);
		const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4);
		padded.set(data);
		bodies.push(padded);
		offset += padded.length;
	});
	return Buffer.concat([header, ...bodies]);
}

function woff(tables: Table[]): Buffer {
	const header = Buffer.alloc(44 + tables.length * 20);
	header.write('wOFF', 0, 'latin1');
	header.writeUInt32BE(0x00010000, 4);
	header.writeUInt16BE(tables.length, 12);
	let offset = header.length;
	const bodies: Buffer[] = [];
	tables.forEach(([tag, data], i) => {
		const packed = deflateSync(data);
		const stored = packed.length < data.length ? packed : Buffer.from(data);
		const at = 44 + i * 20;
		header.write(tag, at, 'latin1');
		header.writeUInt32BE(offset, at + 4);
		header.writeUInt32BE(stored.length, at + 8);
		header.writeUInt32BE(data.length, at + 12);
		const padded = Buffer.alloc(Math.ceil(stored.length / 4) * 4);
		padded.set(stored);
		bodies.push(padded);
		offset += padded.length;
	});
	return Buffer.concat([header, ...bodies]);
}

const KNOWN: Record<string, number> = { head: 1, name: 5, 'OS/2': 6, post: 7, fvar: 47 };

function woff2(tables: Table[]): Buffer {
	const directory: number[] = [];
	for (const [tag, data] of tables) {
		directory.push(KNOWN[tag] ?? 63);
		if (!(tag in KNOWN)) directory.push(...Buffer.from(tag, 'latin1'));
		let length = data.length;
		const digits: number[] = [];
		do {
			digits.unshift(length & 0x7f);
			length = Math.floor(length / 128);
		} while (length);
		directory.push(...digits.map((digit, i) => (i < digits.length - 1 ? digit | 0x80 : digit)));
	}
	const stream = brotliCompressSync(Buffer.concat(tables.map(([, data]) => data)));
	const header = Buffer.alloc(48);
	header.write('wOF2', 0, 'latin1');
	header.writeUInt32BE(0x00010000, 4);
	header.writeUInt16BE(tables.length, 12);
	header.writeUInt32BE(stream.length, 20);
	return Buffer.concat([header, Buffer.from(directory), stream]);
}

const variable: Table[] = [
	['name', nameTable({ 0: 'Copyright 2024 The Test Project Authors', 1: 'Test Sans', 2: 'Regular', 13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1.', 14: 'https://openfontlicense.org' })],
	['OS/2', os2(400, false)],
	['post', post(false)],
	['fvar', fvar([['opsz', 9, 14, 144], ['wght', 100, 400, 900]])],
	['zzzz', new Uint8Array(10)]
];

const italicMono: Table[] = [
	['name', nameTable({ 1: 'Test Mono', 2: 'Bold Italic', 16: 'Test Mono', 17: 'Bold Italic' })],
	['OS/2', os2(700, true)],
	['post', post(true)]
];

describe('parseFont', () => {
	for (const [format, build] of [
		['TrueType', sfnt],
		['WOFF', woff],
		['WOFF2', woff2]
	] as const)
		it(`reads a variable font as ${format}`, async () => {
			const font = await parseFont(build(variable));
			expect(font.format).toBe(format);
			const [face] = font.faces;
			expect(face.family).toBe('Test Sans');
			expect(face.weight).toBe(400);
			expect(face.italic).toBe(false);
			expect(face.monospace).toBe(false);
			expect(face.axes?.map((axis) => axis.tag)).toEqual(['wght', 'opsz']);
			expect(weightsOf(face)).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900]);
			expect(licenseName(face)).toBe('SIL Open Font License');
			expect(face.copyright).toContain('Test Project');
		});

	it('reads weight, style and fixed pitch of a static face', async () => {
		const [face] = (await parseFont(woff2(italicMono))).faces;
		expect(face).toMatchObject({ family: 'Test Mono', subfamily: 'Bold Italic', weight: 700, italic: true, monospace: true });
		expect(face.axes).toBeUndefined();
		expect(weightsOf(face)).toEqual([700]);
		expect(licenseName(face)).toBeUndefined();
	});

	it('reads the fonts a capture downloaded', async () => {
		const root = 'fixtures/existing/captures';
		for (const capture of readdirSync(root))
			for (const file of readdirSync(`${root}/${capture}/fonts`)) {
				const font = await parseFont(readFileSync(`${root}/${capture}/fonts/${file}`));
				expect(font.format).toBe('WOFF2');
				expect(font.faces[0].family).toMatch(/^(Fraunces|DM Sans)$/);
			}
	});

	it('refuses what is not a font, with a reason', async () => {
		await expect(parseFont(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toThrow(/picture/);
		await expect(parseFont(Buffer.from('%PDF-1.7 and more bytes'))).rejects.toThrow(/PDF/);
		await expect(parseFont(Buffer.from('hello, this is just text'))).rejects.toThrow(/not a TTF/);
		await expect(parseFont(woff2(variable).subarray(0, 60))).rejects.toThrow(/cut off|damaged|shorter/);
		await expect(parseFont(sfnt([['OS/2', os2(400, false)]]))).rejects.toThrow(/family name/);
	});
});

describe('a font that unpacks to far more than it declares', () => {
	// A stream of zeros, packed small; unpacked it would be far beyond the table it claims to be.
	const zeros = Buffer.alloc(8 * 1024 * 1024);
	it('refuses a WOFF2 whose brotli stream outgrows its directory, without unpacking it all', async () => {
		const honest = woff2([['OS/2', os2(400, false)]]);
		const packed = brotliCompressSync(zeros);
		const header = Buffer.from(honest.subarray(0, 48));
		header.writeUInt32BE(packed.length, 20);
		// The directory of the honest file (one OS/2 table of 78 bytes), then the bomb.
		const dir = honest.subarray(48, honest.length - honest.readUInt32BE(20));
		const bomb = Buffer.concat([header, dir, packed]);
		expect(bomb.length).toBeLessThan(20_000);
		await expect(parseFont(bomb)).rejects.toThrow(/unpacks to far more than it says it holds/);
	});
	it('refuses a WOFF table whose zlib stream outgrows its declared length', async () => {
		const honest = woff([['OS/2', os2(400, false)]]);
		const packed = deflateSync(zeros);
		const header = Buffer.from(honest.subarray(0, 64));
		header.writeUInt32BE(packed.length, 44 + 8);
		// It says it unpacks to 4 MB (so it is unpacked at all), and would unpack to 8 MB.
		header.writeUInt32BE(4 * 1024 * 1024, 44 + 12);
		const bomb = Buffer.concat([header, packed]);
		await expect(parseFont(bomb)).rejects.toThrow(/unpacks to far more than it says it holds/);
	});
});
