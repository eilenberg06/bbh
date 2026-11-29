/** The colour reading: which of a brand's colours plays which part, and what goes on the table. */
import { readFileSync } from 'node:fs';
import { formatHex, parse } from 'culori';
import { describe, expect, it } from 'vitest';
import type { Brand, ColorValue, Entry } from '#lib/brand-json.ts';
import type { Draft, Palette } from '#lib/brand.ts';
import type { Extract, SeenColor, Source, SourceKind } from '#lib/intake.ts';
import type { Evidence } from '../index.ts';
import { harmonyOf, mapColors, neutralOf, readColors } from './reading.ts';
import { collect, type Seen } from './seen.ts';
import { CAPTURE_DIR, LOGO_ID, TEXT_ID, WEBSITE_ID } from '#lib/existing-fixture.ts';

const RUN = CAPTURE_DIR;
const fixtureBrand = () => JSON.parse(readFileSync(`${RUN}/brand.json`, 'utf8')) as Brand;
const fixtureSources = () => (JSON.parse(readFileSync('fixtures/existing/sources.json', 'utf8')) as Source[]).filter((source) => source.status === 'read');

const draft = { name: 'Test', chosen: {}, options: {} } as Draft;

function evidenceOf(sources: Source[], brand?: Brand): Evidence {
	const site = sources.find((source) => source.kind === 'website');
	return {
		draft,
		sources,
		extracts: sources.flatMap((source) => (source.extract ? [{ source, extract: source.extract }] : [])),
		captured: brand && site ? { brand, source: site, captureId: 'test', dir: RUN } : undefined
	};
}

/** The exact colour a token shows, as a hex value. */
const shown = (token: string) => formatHex(parse(token))!.toUpperCase();

/** Whether the token shows exactly that colour on a screen. */
const shows = (token: string, hex: string) => shown(token) === hex;

const passes = (palette: Palette) => palette.checks.every((check) => check.pass);

function source(kind: SourceKind, id: string, extract: Partial<Extract>): Source {
	return { id, kind, name: id, addedAt: '', status: 'read', extract: { summary: '', notes: [], ...extract } };
}

const color = (hex: string, share: number, usage: Partial<ColorValue['usage']>, role = 'neutral', extra: Partial<Entry<ColorValue>> = {}): Entry<ColorValue> => ({
	id: `color-${hex}`,
	value: { hex, share, family: '', usage: { background: 0, text: 0, border: 0, graphic: 0, ...usage } },
	role,
	source: 'observed',
	confidence: 0.9,
	evidence: [],
	...extra
});

/** A captured site with the given colours and one kind of primary button. */
function site(colors: Entry<ColorValue>[], button?: { background: string; color: string }): Brand {
	const brand = fixtureBrand();
	brand.colors = colors;
	brand.cssVariables = [];
	brand.conflicts = [];
	brand.components.card = null;
	// The fixture's logo would add its colours; these cases are about the site's colours alone.
	brand.logos = [];
	brand.components.buttons = button
		? [{ ...fixtureBrand().components.buttons[0], value: { ...fixtureBrand().components.buttons[0].value, ...button } }]
		: [];
	return brand;
}

const website: Source = { id: 'web', kind: 'website', name: 'example.test', addedAt: '', status: 'read', extract: { summary: '', notes: [] } };

describe('reading the fixture bakery', () => {
	const reading = readColors(evidenceOf(fixtureSources(), fixtureBrand()))!;
	const palette = reading.value;

	it('keeps the rust as the brand colour, exactly, with white text', () => {
		expect(palette.recipe.anchor).toBe('#B4472B');
		expect(shows(palette.light.primary, '#B4472B')).toBe(true);
		expect(shown(palette.light['primary-foreground'])).toBe('#FFFFFF');
	});

	it("keeps the cream page, the ink text, the white cards and the oat lines", () => {
		expect(shows(palette.light.background, '#F6EFE4')).toBe(true);
		expect(shows(palette.light.foreground, '#2B211B')).toBe(true);
		expect(shows(palette.light.card, '#FFFFFF')).toBe(true);
		expect(shows(palette.light.border, '#E7DAC5')).toBe(true);
	});

	it('uses moss and honey as the further colours', () => {
		expect(shows(palette.light['accent-foreground'], '#5E6B3A')).toBe(true);
		expect(shows(palette.light['chart-1'], '#B4472B')).toBe(true);
		expect(shows(palette.light['chart-2'], '#5E6B3A')).toBe(true);
		expect(shows(palette.light['chart-3'], '#C9892B')).toBe(true);
	});

	it("builds dark mode on the brand's own ink with cream text", () => {
		expect(shows(palette.dark.background, '#2B211B')).toBe(true);
		expect(shows(palette.dark.foreground, '#F6EFE4')).toBe(true);
	});

	it('fills the recipe honestly: analogous, warm, between', () => {
		expect(palette.recipe).toEqual({ anchor: '#B4472B', harmony: 'analogous', neutral: 'warm', distance: 'between' });
	});

	it('passes every pair and is decided, marked as captured', () => {
		expect(passes(palette)).toBe(true);
		expect(reading.alternatives).toBeUndefined();
		expect(reading.origin.from).toBe('captured');
		expect(reading.origin.confidence).toBeGreaterThanOrEqual(0.7);
		expect(reading.origin.sources).toEqual(expect.arrayContaining([WEBSITE_ID, TEXT_ID]));
		// The title names the decision; where it came from is the origin's.
		expect(reading.title).toBe('Terracotta on off-white');
	});
});

describe('collecting colours', () => {
	it('joins the leaflet, the site and the stylesheet names into one entry', () => {
		const { seen } = collect(evidenceOf(fixtureSources(), fixtureBrand()));
		const rust = seen.find((entry) => entry.hex === '#B4472B')!;
		expect(rust.primary).toBe(true);
		expect(rust.declared).toBe(true);
		expect(rust.buttons).toBeGreaterThan(0);
		expect(rust.buttonText).toBe('#FFFFFF');
		// Named in the stylesheet (--rust), but a property's name is code and never shown.
		expect(rust.named).toBe(true);
		expect(rust.names).toEqual([]);
		// The uploaded logo is drawn in it too.
		expect(rust.sources.sort()).toEqual([LOGO_ID, TEXT_ID, WEBSITE_ID].sort());
		expect(seen.find((entry) => entry.hex === '#E7DAC5')?.named).toBe(true);
	});

	it('takes the declared value over a rendering a hair apart', () => {
		const brand = site([color('#B5482C', 0.05, { background: 0.05 }, 'primary')]);
		const text = source('text', 'leaflet', { colors: [{ hex: '#b4472b', share: 0, where: 'named in the text' }] });
		const { seen } = collect(evidenceOf([website, text], brand));
		expect(seen).toHaveLength(1);
		expect(seen[0].hex).toBe('#B4472B');
	});
});

describe('when the material disagrees', () => {
	it('follows the guideline and offers the site as an alternative', () => {
		const brand = site(
			[
				color('#FFFFFF', 0.8, { background: 0.8 }, 'background'),
				color('#111111', 0.1, { text: 0.1 }, 'text'),
				color('#E4572E', 0.03, { background: 0.03 }, 'primary'),
				color('#1F4FA8', 0, {}, 'primary', { source: 'declared', value: { hex: '#1F4FA8', share: 0, family: 'blue', name: 'Harbour blue', group: 'Primary', usage: { background: 0, text: 0, border: 0, graphic: 0 } } })
			],
			{ background: '#E4572E', color: '#FFFFFF' }
		);
		const reading = readColors(evidenceOf([website], brand))!;
		expect(reading.value.recipe.anchor).toBe('#1F4FA8');
		expect(reading.title).toBe('Harbour blue on white');
		expect(reading.origin.confidence).toBeLessThan(0.7);
		expect(reading.alternatives?.map((option) => option.title)).toEqual(['As on the site', 'Computed from Harbour blue']);
		expect(reading.alternatives?.[0].value.recipe.anchor).toBe('#E4572E');
		expect(reading.reason).toContain('#E4572E');
	});

	it("takes the capture's question about a drifted colour, and keeps the two versions apart", () => {
		const brand = fixtureBrand();
		brand.colors.push(
			color('#8F3520', 0, {}, 'primary', {
				source: 'declared',
				value: { hex: '#8F3520', share: 0, family: 'red', name: 'Crust rust', group: 'Primary', usage: { background: 0, text: 0, border: 0, graphic: 0 } }
			})
		);
		const question = 'The site uses #B4472B where the guidelines specify Crust rust #8F3520. Same colour drifting, or a different one?';
		brand.conflicts = [{ id: 'q', topic: 'colour', question, declared: '#8F3520', observed: '#B4472B', related: [], evidence: [] }];
		const sources = fixtureSources().filter((source) => source.kind === 'website');
		const reading = readColors(evidenceOf(sources, brand))!;
		expect(reading.value.recipe.anchor).toBe('#8F3520');
		expect(reading.value.recipe.harmony).toBe('analogous');
		expect(reading.reason).toContain(question);
		const site = reading.alternatives![0];
		expect(site.title).toBe('As on the site');
		expect(site.value.recipe.anchor).toBe('#B4472B');
		// Neither version of the rust shows up as a further colour of the other.
		const charts = (palette: Palette) => [1, 2, 3, 4, 5].map((n) => shown(palette.light[`chart-${n}` as 'chart-1']));
		expect(charts(reading.value)).not.toContain('#B4472B');
		expect(charts(site.value)).not.toContain('#8F3520');
	});
});

describe('when the brand fails contrast', () => {
	const brand = site(
		[
			color('#FFFFFF', 0.85, { background: 0.85 }, 'background'),
			color('#9A9A9A', 0.05, { text: 0.05 }, 'text'),
			color('#F2B705', 0.04, { background: 0.04 }, 'primary')
		],
		{ background: '#F2B705', color: '#FFFFFF' }
	);
	const reading = readColors(evidenceOf([website], brand))!;

	it('keeps the measured colours and reports the pairs that fail', () => {
		expect(shows(reading.value.light.foreground, '#9A9A9A')).toBe(true);
		expect(shows(reading.value.light.primary, '#F2B705')).toBe(true);
		const failed = reading.value.checks.filter((check) => !check.pass);
		expect(failed.map((check) => `${check.mode} ${check.text}`)).toContain('light foreground');
		expect(reading.reason).toContain('Below 4.5 to 1');
	});

	it('does not set white text the brand uses where it cannot be read', () => {
		expect(shown(reading.value.light['primary-foreground'])).not.toBe('#FFFFFF');
		expect(reading.value.adjusted.join(' ')).toContain('text on its colour');
	});

	it('offers a repaired palette that passes and the computed one', () => {
		expect(reading.alternatives?.map((option) => option.title)).toEqual(['Repaired for contrast', 'Computed from #F2B705']);
		expect(reading.reason).toContain('The brand sets #FFFFFF text on #F2B705');
		for (const option of reading.alternatives!) expect(passes(option.value)).toBe(true);
		expect(reading.alternatives![0].value.adjusted.length).toBeGreaterThan(0);
	});
});

describe('other kinds of material', () => {
	it('reads a dark site as the dark mode and completes the light one', () => {
		const brand = site(
			[
				color('#0F0F14', 0.8, { background: 0.8 }, 'background'),
				color('#F5F5F7', 0.1, { text: 0.1 }, 'text'),
				color('#7C3AED', 0.03, { background: 0.03 }, 'primary')
			],
			{ background: '#7C3AED', color: '#FFFFFF' }
		);
		const palette = readColors(evidenceOf([website], brand))!.value;
		expect(shows(palette.dark.background, '#0F0F14')).toBe(true);
		expect(shows(palette.dark.foreground, '#F5F5F7')).toBe(true);
		expect(shows(palette.light.primary, '#7C3AED')).toBe(true);
		expect(shows(palette.light.background, '#F5F5F7')).toBe(true);
		expect(shows(palette.light.foreground, '#0F0F14')).toBe(true);
		expect(passes(palette)).toBe(true);
	});

	it('takes a guess from pictures alone and puts it on the table', () => {
		const colors: SeenColor[] = [
			{ hex: '#f4f1ea', share: 0.6, where: 'picture' },
			{ hex: '#2f6f5e', share: 0.25, where: 'picture' },
			{ hex: '#d98a3d', share: 0.1, where: 'picture' }
		];
		const reading = readColors(evidenceOf([source('image', 'photo', { colors })]))!;
		expect(reading.value.recipe.anchor).toBe('#2F6F5E');
		expect(reading.origin.confidence).toBeLessThan(0.7);
		expect(reading.alternatives?.length).toBe(2);
		expect(reading.title).toBe('Green');
	});

	it('reads a PDF guideline that names its primary', () => {
		const colors: SeenColor[] = [
			{ hex: '#0B3D2E', share: 0.2, where: 'swatch', name: 'Forest' },
			{ hex: '#C2410C', share: 0.05, where: 'swatch', name: 'Primary orange' }
		];
		const reading = readColors(evidenceOf([source('pdf', 'guide.pdf', { colors })]))!;
		expect(reading.value.recipe.anchor).toBe('#C2410C');
		expect(reading.reason).toContain('Primary orange');
	});

	it('says nothing when the material has no colour', () => {
		expect(readColors(evidenceOf([source('text', 'note', { text: 'No colours here.' })]))).toBeUndefined();
	});

	it('keeps a black-and-white brand black, with greyscale around it', () => {
		const brand = site(
			[color('#FFFFFF', 0.9, { background: 0.9 }, 'background'), color('#000000', 0.08, { text: 0.08, background: 0.02 }, 'text')],
			{ background: '#000000', color: '#FFFFFF' }
		);
		const palette = readColors(evidenceOf([website], brand))!.value;
		expect(palette.recipe.anchor).toBe('#000000');
		expect(palette.recipe.harmony).toBe('monochrome');
		expect(passes(palette)).toBe(true);
	});
});

const fake = (hex: string, h: number, c = 0.12, extra: Partial<Seen> = {}): Seen => ({
	hex,
	l: 0.6,
	c,
	h,
	share: 0,
	background: 0,
	text: 0,
	elsewhere: 0,
	declared: false,
	primary: false,
	buttons: 0,
	roles: [],
	names: [],
	sources: [],
	where: [],
	...extra
});

describe('the recipe words', () => {
	it('finds the harmony from where the further colours sit on the wheel', () => {
		const brand = fake('#000001', 30);
		expect(harmonyOf(brand, [])).toBe('monochrome');
		expect(harmonyOf(brand, [fake('#000002', 35)])).toBe('monochrome');
		expect(harmonyOf(brand, [fake('#000002', 62), fake('#000003', 115)])).toBe('analogous');
		expect(harmonyOf(brand, [fake('#000002', 210)])).toBe('complementary');
		expect(harmonyOf(brand, [fake('#000002', 150), fake('#000003', 270)])).toBe('triadic');
	});

	it('finds the grey temperature from the neutrals', () => {
		const brand = fake('#000001', 30);
		expect(neutralOf([fake('#000002', 80, 0.016), fake('#000003', 55, 0.019)], brand)).toBe('warm');
		expect(neutralOf([fake('#000002', 250, 0.02)], brand)).toBe('cool');
		expect(neutralOf([fake('#000002', 0, 0)], brand)).toBe('neutral');
		expect(neutralOf([fake('#000002', 330, 0.02)], fake('#000004', 340))).toBe('neutral');
	});

	it('maps nothing when nothing was seen', () => {
		expect(mapColors([])).toBeUndefined();
	});
});

describe('what the bench of eight made-up brands showed', () => {
	it('does not take a link blue for the brand colour of a black-and-white site', () => {
		const brand = site(
			[
				color('#FFFFFF', 0.98, { background: 0.98 }, 'background'),
				color('#111111', 0.012, { text: 0.0098, background: 0.002 }, 'text'),
				color('#1A73E8', 0.0011, { text: 0.0011 }, 'primary'),
				color('#555555', 0.006, { text: 0.006 }, 'muted text')
			],
			{ background: '#111111', color: '#FFFFFF' }
		);
		const reading = readColors(evidenceOf([website], brand))!;
		expect(reading.value.recipe.anchor).toBe('#111111');
		expect(reading.origin.confidence).toBeLessThan(0.7);
		expect(reading.alternatives?.[0].title).toBe('With #1A73E8');
	});

	it('takes the strongest text colour, not the grey of the large lead paragraphs, and keeps that grey as muted text', () => {
		const brand = site(
			[
				color('#FAF7F0', 0.82, { background: 0.82 }, 'background'),
				color('#0A0A0A', 0.16, { background: 0.15, text: 0.0103 }, 'surface'),
				color('#6E6A63', 0.0066, { text: 0.0066 }, 'text'),
				color('#B8964E', 0.009, { background: 0.005 }, 'primary')
			],
			{ background: '#B8964E', color: '#0A0A0A' }
		);
		const palette = readColors(evidenceOf([website], brand))!.value;
		expect(shows(palette.light.foreground, '#0A0A0A')).toBe(true);
		expect(shows(palette.light['muted-foreground'], '#6E6A63')).toBe(true);
		expect(shows(palette.light['primary-foreground'], '#0A0A0A')).toBe(true);
	});

	it("takes the capture's doubt between two colours to the table", () => {
		const brand = site(
			[
				color('#FFFFFF', 0.55, { background: 0.55 }, 'background'),
				color('#1F2A30', 0.016, { text: 0.012 }, 'text'),
				color('#0F6E5A', 0.1, { background: 0.1 }, 'primary'),
				color('#E4572E', 0.0026, { background: 0.0026 }, 'accent')
			],
			{ background: '#E4572E', color: '#FFFFFF' }
		);
		const question = 'Main buttons are filled #E4572E, while the most-used brand colour is #0F6E5A. Which one signals “act here”?';
		brand.conflicts = [{ id: 'q', topic: 'colour', question, observed: '#E4572E #0F6E5A', related: [], evidence: [] }];
		const reading = readColors(evidenceOf([website], brand))!;
		expect(reading.value.recipe.anchor).toBe('#E4572E');
		expect(reading.origin.confidence).toBeLessThan(0.7);
		expect(reading.reason).toContain(question);
		expect(reading.alternatives?.[0].value.recipe.anchor).toBe('#0F6E5A');
	});

	it("puts a brand's own button label that does not read on the table instead of deciding a new one", () => {
		const brand = site(
			[color('#FFFFFF', 0.8, { background: 0.8 }, 'background'), color('#1A1A1A', 0.02, { text: 0.02 }, 'text'), color('#FF5A5F', 0.1, { background: 0.1 }, 'primary')],
			{ background: '#FF5A5F', color: '#FFFFFF' }
		);
		const reading = readColors(evidenceOf([website], brand))!;
		expect(shown(reading.value.light['primary-foreground'])).not.toBe('#FFFFFF');
		expect(reading.alternatives?.[0].title).toBe('With its own white text');
		expect(shown(reading.alternatives![0].value.light['primary-foreground'])).toBe('#FFFFFF');
	});

	it('never shows a custom property name as a colour name', () => {
		const brand = site([color('#0B0F14', 0.9, { background: 0.9 }, 'background'), color('#39FF88', 0.005, { background: 0.005 }, 'primary')], {
			background: '#39FF88',
			color: '#0B0F14'
		});
		brand.cssVariables = [
			{ name: '--bg', value: '#0B0F14' },
			{ name: '--volt', value: '#39FF88' }
		] as Brand['cssVariables'];
		const { seen } = collect(evidenceOf([website], brand));
		expect(seen.find((entry) => entry.hex === '#0B0F14')?.names).toEqual([]);
		expect(seen.find((entry) => entry.hex === '#39FF88')?.names).toEqual([]);
		expect(seen.find((entry) => entry.hex === '#39FF88')?.named).toBe(true);
	});
});
