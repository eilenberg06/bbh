import { describe, expect, it } from 'vitest';
import type { Source } from '#lib/intake.ts';
import {
	adoptReadiness,
	adoptionLines,
	detailLine,
	filePreview,
	fileSize,
	foundCounts,
	looksLikeAddress,
	newestFirst,
	safeHex,
	sentences,
	shapeLabels,
	splitAddresses,
	tallyLine
} from './describe.ts';

/** Tests for the shared words of the collecting pieces. */

const source = (patch: Partial<Source>): Source => ({
	id: 'text-1',
	kind: 'text',
	name: 'A text',
	addedAt: '2026-11-28T10:00:00.000Z',
	status: 'read',
	...patch
});

describe('safeHex', () => {
	it('keeps hex colours and refuses anything else', () => {
		expect(safeHex('#B4472B')).toBe('#b4472b');
		expect(safeHex('#fff')).toBe('#fff');
		expect(safeHex('red')).toBeUndefined();
		expect(safeHex('#b4472b; background: url(x)')).toBeUndefined();
		expect(safeHex(undefined)).toBeUndefined();
	});
});

describe('fileSize', () => {
	it('says sizes in plain units', () => {
		expect(fileSize(451)).toBe('451 B');
		expect(fileSize(12_400)).toBe('12 KB');
		expect(fileSize(2_500_000)).toBe('2.5 MB');
		expect(fileSize(31_000_000)).toBe('31 MB');
	});
});

describe('tallyLine and adoptReadiness', () => {
	it('says when nothing is there', () => {
		expect(tallyLine([])).toBe('Nothing collected yet.');
		expect(adoptReadiness([]).ready).toBe(false);
	});
	it('counts by status', () => {
		const list = [source({}), source({ status: 'reading' }), source({ status: 'queued' }), source({ status: 'failed' })];
		expect(tallyLine(list)).toBe('4 sources: 1 read, 2 being read, 1 failed');
		const readiness = adoptReadiness(list);
		expect(readiness.ready).toBe(true);
		expect(readiness.why).toContain('2 sources are still being read');
	});
	it('waits for the first read source', () => {
		expect(adoptReadiness([source({ status: 'reading' })]).ready).toBe(false);
		expect(adoptReadiness([source({ status: 'failed' })]).why).toContain('could be read');
	});
});

describe('foundCounts and shapeLabels', () => {
	it('lists what an extract holds in a fixed order', () => {
		const extract = {
			summary: '',
			notes: [],
			colors: [{ hex: '#b4472b', share: 0.3, where: 'buttons' }],
			fonts: [
				{ family: 'Fraunces', weights: [600], where: 'headings' },
				{ family: 'DM Sans', weights: [400], where: 'body' }
			],
			copy: { headlines: ['Slow bread'], body: [], buttons: ['Order'] },
			radii: [20, 999],
			motion: { durations: [220], easings: ['ease'] }
		};
		expect(foundCounts(extract)).toEqual(['1 colour', '2 typefaces', '2 lines of copy', '2 radii', '1 duration']);
		expect(shapeLabels(extract)).toEqual(['Radius 20 px, 999 px', 'Motion 220 ms']);
	});
	it('is empty for a bare extract', () => {
		expect(foundCounts({ summary: 'x', notes: [] })).toEqual([]);
	});
});

describe('detailLine and filePreview', () => {
	it('names kind and size', () => {
		const logo = source({
			id: 'logo-1',
			kind: 'logo',
			file: { name: 'logo.svg', type: 'image/svg+xml', size: 451, path: 'logo.svg' }
		});
		expect(detailLine(logo)).toBe('Logo · 451 B');
		expect(filePreview(logo)).toBe('/sources/logo-1/logo.svg');
		expect(detailLine(source({ text: 'one two three' }))).toBe('Text · 3 words');
	});
	it('does not show a PDF or a font as a picture', () => {
		expect(filePreview(source({ kind: 'pdf', file: { name: 'a.pdf', type: 'application/pdf', size: 1, path: 'a.pdf' } }))).toBeUndefined();
		expect(filePreview(source({ kind: 'font', file: { name: 'a.woff2', type: 'font/woff2', size: 1, path: 'a.woff2' } }))).toBeUndefined();
	});
});

describe('adoptionLines', () => {
	it('reads the reply of adopt_brand', () => {
		const { title, lines } = adoptionLines('Lumen & Rye, adopted from its material:\n- colors: decided #B4472B\n- fonts: options A, B, C');
		expect(title).toBe('Lumen & Rye, adopted from its material');
		expect(lines).toEqual([
			{ area: 'colors', text: 'decided #B4472B' },
			{ area: 'fonts', text: 'options A, B, C' }
		]);
	});
});

describe('addresses and sentences', () => {
	it('splits pasted lists of addresses', () => {
		expect(splitAddresses('instagram.com/a\nlinkedin.com/company/a, instagram.com/a')).toEqual([
			'instagram.com/a',
			'linkedin.com/company/a'
		]);
	});
	it('checks an address loosely', () => {
		expect(looksLikeAddress('lumenandrye.com')).toBe(true);
		expect(looksLikeAddress('http://localhost:4173')).toBe(true);
		expect(looksLikeAddress('lumen and rye')).toBe(false);
		expect(looksLikeAddress('bakery')).toBe(false);
		expect(looksLikeAddress('')).toBe(false);
	});
	it('counts sentences', () => {
		expect(sentences('A bakery. For the street! Why not?')).toBe(3);
		expect(sentences('')).toBe(0);
	});
	it('sorts newest first', () => {
		const list = [source({ id: 'a', addedAt: '2026-01-01' }), source({ id: 'b', addedAt: '2026-02-01' })];
		expect(newestFirst(list).map((s) => s.id)).toEqual(['b', 'a']);
	});
});
