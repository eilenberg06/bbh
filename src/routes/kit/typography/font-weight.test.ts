// Tests for checking that a brand's font files are the cuts they are registered as.
import { readFileSync, readdirSync } from 'node:fs';
import { brotliCompressSync, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { FontFace } from '#lib/brand.ts';
import { EXISTING, WEBSITE_ID } from '#lib/existing-fixture.ts';
import { capturedName, declaredWeight, faceWarnings, showsFontWarnings, weightFromName } from './font-weight.ts';

/** A minimal sfnt with only an OS/2 table carrying `weight`. */
function sfnt(weight: number): Buffer {
	const os2 = Buffer.alloc(8);
	os2.writeUInt16BE(weight, 4);
	const head = Buffer.alloc(12 + 16);
	head.writeUInt32BE(0x00010000, 0);
	head.writeUInt16BE(1, 4);
	head.write('OS/2', 12, 'latin1');
	head.writeUInt32BE(28, 20);
	head.writeUInt32BE(8, 24);
	return Buffer.concat([head, os2]);
}

/** The same as WOFF 1, its table compressed. */
function woff(weight: number): Buffer {
	const os2 = Buffer.alloc(64);
	os2.writeUInt16BE(weight, 4);
	const packed = deflateSync(os2);
	const header = Buffer.alloc(44 + 20);
	header.write('wOFF', 0, 'latin1');
	header.writeUInt16BE(1, 12);
	header.write('OS/2', 44, 'latin1');
	header.writeUInt32BE(64, 48);
	header.writeUInt32BE(packed.length, 52);
	header.writeUInt32BE(os2.length, 56);
	return Buffer.concat([header, packed]);
}

describe('weightFromName', () => {
	it('reads the weight word of a captured family name', () => {
		expect(weightFromName('FuturaRS20_EL_Bold')).toBe(700);
		expect(weightFromName('FuturaRS20_el_light')).toBe(300);
		expect(weightFromName('Inter SemiBold')).toBe(600);
		expect(weightFromName('Klarna Text ExtraBold')).toBe(800);
		expect(weightFromName('Klarna Title')).toBeUndefined();
	});
});

describe('declaredWeight', () => {
	it('reads the OS/2 weight from TrueType and WOFF', () => {
		expect(declaredWeight(sfnt(700))).toBe(700);
		expect(declaredWeight(woff(300))).toBe(300);
		expect(declaredWeight(Buffer.from('not a font at all'))).toBeUndefined();
	});

	it('does not unpack a font past what it declares', () => {
		// A WOFF 2 file of a few hundred bytes that declares one 96-byte OS/2 table and holds 8 MB of zeros.
		const stream = brotliCompressSync(Buffer.alloc(8 * 1024 * 1024));
		const head = Buffer.alloc(48);
		head.write('wOF2', 0, 'latin1');
		head.writeUInt16BE(1, 12);
		head.writeUInt32BE(stream.length, 20);
		const bomb2 = Buffer.concat([head, Buffer.from([6, 96]), stream]);
		expect(bomb2.length).toBeLessThan(2000);
		expect(declaredWeight(bomb2)).toBeUndefined();

		// A WOFF table that declares a little more than its packed size (so it is inflated) and holds 4 MB.
		const packed = deflateSync(Buffer.alloc(4 * 1024 * 1024));
		const woffHead = Buffer.alloc(44 + 20);
		woffHead.write('wOFF', 0, 'latin1');
		woffHead.writeUInt16BE(1, 12);
		woffHead.write('OS/2', 44, 'latin1');
		woffHead.writeUInt32BE(64, 48);
		woffHead.writeUInt32BE(packed.length, 52);
		woffHead.writeUInt32BE(packed.length + 100, 56);
		expect(declaredWeight(Buffer.concat([woffHead, packed]))).toBeUndefined();
	});

	it('reads the WOFF 2 files of the bakery fixture', () => {
		const folder = `${EXISTING}/sources/${WEBSITE_ID}/fonts`;
		for (const name of readdirSync(folder)) {
			const weight = declaredWeight(readFileSync(`${folder}/${name}`));
			expect(weight).toBeGreaterThanOrEqual(100);
			expect(weight).toBeLessThanOrEqual(900);
		}
	});
});

describe('faceWarnings', () => {
	const face: FontFace = {
		family: 'FuturaRS20 EL',
		weights: [400],
		fallback: 'sans-serif',
		source: 'files',
		files: [
			{ url: '/sources/web/fonts/a.woff', weight: '400', style: 'normal' },
			{ url: '/sources/web/fonts/b.woff', weight: '400', style: 'normal' }
		]
	};

	it('says when a bold file is registered as regular, and when two files share a weight (Ritter Sport)', () => {
		const actual = (url: string) => (url.endsWith('b.woff') ? { weight: 700, name: 'FuturaRS20_EL_Bold' } : { weight: 300, name: 'FuturaRS20_EL_Light' });
		const warnings = faceWarnings(face, actual);
		expect(warnings[0]).toContain('b.woff is a bold cut (700, by “FuturaRS20_EL_Bold”) registered as 400');
		expect(warnings.at(-1)).toContain('2 files are registered as 400 normal');
		expect(warnings).toHaveLength(2);
	});

	it('says nothing about files that are what they claim', () => {
		const one = { ...face, files: [face.files![0]] };
		expect(faceWarnings(one, () => ({ weight: 400 }))).toEqual([]);
		expect(faceWarnings(one, () => ({}))).toEqual([]);
	});
});

describe('capturedName', () => {
	it('finds the name the capture recorded for a file', () => {
		const sources = [{ id: 'website-1', extract: { summary: '', notes: [], fonts: [{ family: 'X_Bold', weights: [400], where: '', file: 'fonts/b.woff' }] } }];
		expect(capturedName('/sources/website-1/fonts/b.woff', sources)).toBe('X_Bold');
		expect(capturedName('https://elsewhere.test/b.woff', sources)).toBeUndefined();
	});
});

describe('showsFontWarnings', () => {
	it('shows the warning to the team, not to the public of a signed-off kit', () => {
		expect(showsFontWarnings('member')).toBe(true);
		expect(showsFontWarnings('admin')).toBe(true);
		expect(showsFontWarnings('public')).toBe(false);
	});
});
