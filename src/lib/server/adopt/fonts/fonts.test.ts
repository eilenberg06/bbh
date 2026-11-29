import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft, FontSystem } from '#lib/brand.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Extract, Source } from '#lib/intake.ts';
import { FONT_SYSTEMS } from '#lib/presets.ts';
import { rules } from '../../audit/rules/type.ts';
import type { Evidence } from '../index.ts';
import { closestPresets, standInFor, traitsOf } from './character.ts';
import { googleFamily, nearestWeight } from './google.ts';
import { cleanFamily, readFonts, type FontFiles } from './read.ts';
import { WEBSITE_ID } from '#lib/existing-fixture.ts';

/** The bakery fixture: its captured website, as `gather` hands it to the adopters. */

const captureDir = `fixtures/existing/captures/${readdirSync('fixtures/existing/captures')[0]}`;
const brand = () => JSON.parse(readFileSync(`${captureDir}/brand.json`, 'utf8')) as Brand;
const fixtureSources = () => (JSON.parse(readFileSync('fixtures/existing/sources.json', 'utf8')) as Source[]).filter((source) => source.status === 'read');

const draft = (): Draft => ({
	name: 'Lumen & Rye',
	idea: '',
	material: '',
	createdAt: '2026-11-28T00:00:00.000Z',
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: [],
	path: 'existing'
});

function evidence(captured: Brand | null = brand(), extra: { source: Source; extract: Extract }[] = []): Evidence {
	// Without the capture, the website is left out altogether: its extract names the same faces.
	const own = captured ? fixtureSources() : fixtureSources().filter((source) => source.kind !== 'website');
	const sources = [...own, ...extra.map((entry) => entry.source)];
	const website = sources.find((source) => source.kind === 'website')!;
	return {
		draft: draft(),
		sources,
		extracts: sources.flatMap((source) => (source.extract ? [{ source, extract: source.extract }] : [])),
		captured: captured ? { brand: captured, source: website, captureId: website.captureId!, dir: captureDir } : undefined
	};
}

/** A disk that has nothing yet and records what is copied. */
function memoryDisk(present: string[] = []): FontFiles & { copied: string[] } {
	const files = new Set(present);
	const copied: string[] = [];
	return {
		copied,
		has: (sourceId, file) => files.has(`${sourceId}/${file}`),
		copyFromCapture(dir, file, sourceId) {
			if (!readdirSync(`${dir}/${file.split('/').slice(0, -1).join('/')}`).includes(file.split('/').pop()!)) return false;
			files.add(`${sourceId}/${file}`);
			copied.push(`${sourceId}/${file}`);
			return true;
		}
	};
}

const withSystem = (fonts: FontSystem): Draft => ({ ...draft(), chosen: { fonts } });

async function typeFindings(fonts: FontSystem, captured = brand()): Promise<Finding[]> {
	const context = { draft: withSystem(fonts), sources: [], extracts: [], captured };
	const out: Finding[] = [];
	for (const rule of rules) out.push(...(await rule.check(context)));
	return out;
}

describe('the bakery as captured', () => {
	it('decides Fraunces for headings and DM Sans for text, both from Google Fonts', () => {
		const reading = readFonts(evidence(), memoryDisk())!;
		expect(reading.area).toBe('fonts');
		expect(reading.value.id).toBe('captured');
		expect(reading.value.heading).toMatchObject({ family: 'Fraunces', source: 'google', weights: [600] });
		expect(reading.value.body).toMatchObject({ family: 'DM Sans', source: 'google', weights: [400, 500, 600, 700] });
		expect(reading.value.heading.fallback).toContain('serif');
		expect(reading.value.mono.family).toBe('JetBrains Mono');
		expect(reading.value.character).toBe('premium');
		expect(reading.origin.confidence).toBeGreaterThanOrEqual(0.7);
		expect(reading.origin.sources).toEqual([WEBSITE_ID]);
		expect(reading.alternatives).toBeUndefined();
		expect(reading.reason).toMatch(/Fraunces sets the headings and DM Sans the running text/);
		expect(reading.reason).toMatch(/on Google Fonts/);
		expect(reading.title).toBe('Fraunces and DM Sans');
	});

	it('raises no blocker in the audit', async () => {
		const reading = readFonts(evidence(), memoryDisk())!;
		const findings = await typeFindings(reading.value);
		expect(findings.filter((finding) => finding.severity === 'blocker')).toEqual([]);
		expect(findings.filter((finding) => finding.rule === 'type-weights' || finding.rule === 'type-mono')).toEqual([]);
	});

	it('comes back the same when read again', () => {
		expect(readFonts(evidence(), memoryDisk())).toEqual(readFonts(evidence(), memoryDisk()));
	});
});

/** The fixture with its two faces renamed to families Google does not serve. */
function renamed(heading: string, body: string, keepFiles = true): Brand {
	const copy = brand();
	const rename = (from: string, to: string) => {
		for (const entry of copy.typography.families)
			if (entry.value.family === from) {
				entry.value.family = to;
				if (!keepFiles) entry.value.files = [];
			}
		for (const entry of copy.typography.styles) if (entry.value.family === from) entry.value.family = to;
	};
	rename('Fraunces', heading);
	rename('DM Sans', body);
	return copy;
}

describe('faces that are not on Google Fonts', () => {
	it('load from the site\'s own files, copied into the website source where the reader has not', () => {
		const disk = memoryDisk([`${WEBSITE_ID}/fonts/f71cbe2c464a.woff2`]);
		const reading = readFonts(evidence(renamed('Lumen Display', 'Lumen Text')), disk)!;
		expect(reading.value.heading).toMatchObject({
			family: 'Lumen Display',
			source: 'files',
			weights: [600],
			files: [{ url: `/sources/${WEBSITE_ID}/fonts/8e8d2721ca93.woff2`, weight: '600', style: 'normal', format: 'woff2' }]
		});
		// One file named for three weights: one rule with the range.
		expect(reading.value.body).toMatchObject({
			family: 'Lumen Text',
			source: 'files',
			weights: [400, 500, 700],
			files: [{ url: `/sources/${WEBSITE_ID}/fonts/f71cbe2c464a.woff2`, weight: '400 700', style: 'normal', format: 'woff2' }]
		});
		// The body file was there already (the website reader copies it); only the heading's was copied.
		expect(disk.copied).toEqual([`${WEBSITE_ID}/fonts/8e8d2721ca93.woff2`]);
		expect(reading.reason).toMatch(/own font files/);
		expect(reading.alternatives).toBeUndefined();
	});

	it('pass the audit\'s loading and weight rules when they come with files', async () => {
		const reading = readFonts(evidence(renamed('Lumen Display', 'Lumen Text')), memoryDisk())!;
		const findings = await typeFindings(reading.value, renamed('Lumen Display', 'Lumen Text'));
		expect(findings.filter((finding) => finding.severity === 'blocker')).toEqual([]);
		expect(findings.filter((finding) => finding.rule === 'type-weights')).toEqual([]);
	});

	it('without files are left to the system and come with Google stand-ins and the closest preset', () => {
		const reading = readFonts(evidence(renamed('Lumen Display', 'Lumen Text', false)), memoryDisk())!;
		expect(reading.value.heading.source).toBe('system');
		expect(reading.value.body.source).toBe('system');
		expect(reading.alternatives).toHaveLength(2);
		const [standIns, preset] = reading.alternatives!;
		expect(standIns.title).toMatch(/^Closest on Google Fonts/);
		for (const face of [standIns.value.heading, standIns.value.body, standIns.value.mono]) expect(face.source ?? 'google').toBe('google');
		expect(FONT_SYSTEMS).toContainEqual(preset.value);
		expect(reading.reason).toMatch(/not on Google Fonts and no font file was found/);
	});

	it('offers the known free stand-in for a licensed face, and keeps the face that loads', () => {
		const reading = readFonts(evidence(renamed('Neue Haas Unica', 'FF Meta', false)), memoryDisk())!;
		const standIns = reading.alternatives![0];
		expect(standIns.title).toBe('Closest on Google Fonts: Inter and Fira Sans');
		expect(standIns.reason).toContain('Fira Sans for FF Meta (a close free stand-in for it)');
		const half = readFonts(evidence(renamed('Fraunces', 'FF Meta', false)), memoryDisk())!;
		expect(half.alternatives![0].value.heading.family).toBe('Fraunces');
		expect(half.alternatives![0].value.body.family).toBe('Fira Sans');
	});

	it('takes a monospace that sets the headings as the heading face', () => {
		const copy = renamed('JetBrains Mono', 'DM Sans');
		const reading = readFonts(evidence(copy), memoryDisk())!;
		expect(reading.value.heading.family).toBe('JetBrains Mono');
		expect(reading.value.body.family).toBe('DM Sans');
		expect(reading.value.mono.family).toBe('JetBrains Mono');
	});

	it('names only stand-ins Google Fonts serves', () => {
		for (const family of ['Helvetica', 'Futura', 'Gotham', 'Avenir', 'Circular', 'FF Meta', 'Frutiger', 'Gill Sans', 'Segoe UI', 'DIN', 'Knockout', 'Garamond', 'Minion Pro', 'Caslon', 'Times', 'Georgia', 'Baskerville', 'Didot', 'Canela', 'Tiempos', 'Charter', 'Recoleta', 'Rockwell', 'VAG Rounded', 'Menlo', 'Courier', 'Brand Serif', 'Brand Grotesk', 'Brand Script', 'Brand Slab', 'Brand Mono', 'Brand Round'])
			expect(googleFamily(standInFor({ family }).family), family).toBeDefined();
	});

	it('a made-up family named in a PDF yields options, nearest in character first', () => {
		const pdf: Source = {
			id: 'pdf-1',
			kind: 'pdf',
			name: 'guidelines.pdf',
			addedAt: '2026-11-28T00:00:00.000Z',
			status: 'read',
			extract: {
				summary: 'A guideline',
				fonts: [
					{ family: 'ABCDEF+BrandfaceSerif-Bold', weights: [], where: 'headings, page 2', role: 'heading' },
					{ family: 'ABCDEF+BrandfaceSans-Regular', weights: [400], where: 'running text', role: 'body' }
				],
				notes: []
			}
		};
		const reading = readFonts(evidence(null, [{ source: pdf, extract: pdf.extract! }]), memoryDisk())!;
		expect(reading.value.heading).toMatchObject({ family: 'Brandface Serif', source: 'system', weights: [700] });
		expect(reading.value.body).toMatchObject({ family: 'Brandface Sans', source: 'system' });
		expect(reading.title).toBe('Brandface Serif and Brandface Sans');
		expect(reading.origin.confidence).toBeLessThan(0.7);
		expect(reading.alternatives).toHaveLength(2);
		// A serif heading over a sans: the presets with a serif heading come first.
		for (const alternative of reading.alternatives!) expect(traitsOf(alternative.value.heading).kind).toBe('serif');
	});

	it('an uploaded font file loads from its own source', () => {
		const font: Source = {
			id: 'font-1',
			kind: 'font',
			name: 'Brandface-Regular.woff2',
			addedAt: '2026-11-28T00:00:00.000Z',
			status: 'read',
			file: { name: 'Brandface-Regular.woff2', type: 'font/woff2', size: 1000, path: 'Brandface-Regular.woff2' },
			extract: { summary: 'A font', fonts: [{ family: 'Brandface', weights: [400], where: 'the uploaded file', file: 'Brandface-Regular.woff2' }], notes: [] }
		};
		const reading = readFonts(evidence(null, [{ source: font, extract: font.extract! }]), memoryDisk(['font-1/Brandface-Regular.woff2']))!;
		expect(reading.value.heading).toBe(reading.value.body);
		expect(reading.value.body).toMatchObject({
			family: 'Brandface',
			source: 'files',
			files: [{ url: '/sources/font-1/Brandface-Regular.woff2', weight: '400', style: 'normal', format: 'woff2' }]
		});
		// One weight only is not sure enough to decide: presets come along.
		expect(reading.alternatives).toHaveLength(2);
	});

	it('a Google family read from a PDF takes Google\'s name and weights', () => {
		const pdf: Source = {
			id: 'pdf-2',
			kind: 'pdf',
			name: 'deck.pdf',
			addedAt: '2026-11-28T00:00:00.000Z',
			status: 'read',
			extract: { summary: 'A deck', fonts: [{ family: 'XYZABC+DMSans-Bold', weights: [], where: 'all text' }], notes: [] }
		};
		const reading = readFonts(evidence(null, [{ source: pdf, extract: pdf.extract! }]), memoryDisk())!;
		expect(reading.value.body).toMatchObject({ family: 'DM Sans', source: 'google' });
		expect(reading.value.body.weights).toEqual([400, 500, 600, 700]);
	});

	it('nothing about type gives no reading', () => {
		expect(readFonts(evidence(null), memoryDisk())).toBeUndefined();
	});
});

describe('names and lists', () => {
	it('cleans family names as stylesheets, PDFs and files write them', () => {
		expect(cleanFamily('"DM Sans"')).toBe('DM Sans');
		expect(cleanFamily('ABCDEF+Fraunces-SemiBoldItalic')).toBe('Fraunces');
		expect(cleanFamily('Inter var')).toBe('Inter');
		expect(cleanFamily('Times New Roman')).toBe('Times New Roman');
		expect(cleanFamily('BrandSans')).toBe('Brand Sans');
		expect(cleanFamily('Evil"; } body { x')).toBe('Evil body x');
	});

	it('knows every preset face as a Google family with the weights the presets use', () => {
		for (const preset of FONT_SYSTEMS)
			for (const face of [preset.heading, preset.body, preset.mono]) {
				const google = googleFamily(face.family);
				expect(google?.family).toBe(face.family);
				for (const weight of face.weights) expect(google!.weights).toContain(weight);
			}
		expect(googleFamily('Helvetica Neue')).toBeUndefined();
		expect(googleFamily('dm-sans')?.family).toBe('DM Sans');
		expect(nearestWeight(450, [400, 500])).toBe(500);
		expect(nearestWeight(650, [400, 700])).toBe(700);
	});

	it('finds presets that keep the brand\'s own face first', () => {
		const closest = closestPresets({ heading: { family: 'Fraunces', fallback: '' }, body: { family: 'DM Sans', fallback: '' }, headingWeight: 600 });
		expect(closest[0].preset.id).toBe('fraunces');
		expect(closest[1].preset.id).toBe('newspaper');
	});
});
