// The compact previews and contact sheets: small enough to be copied by a model, nothing that
// runs, both modes on the page, and faces from files named rather than loaded. Set PREVIEW_OUT to
// a folder to also write every document there (for looking at them in a browser).
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Draft, FontFace, Option, OptionStep } from '#lib/brand.ts';
import { FONT_SYSTEMS, MOTIONS, ROUNDNESS, SURFACES } from '#lib/presets.ts';
import { derivePalette } from '../palette.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-preview-'));
	return { DATA_DIR: data.dir };
});

const { compactPreview, contactSheet, missing } = await import('./index.ts');

afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const option = <S extends OptionStep>(label: 'A' | 'B' | 'C', title: string, value: Option<S>['value']): Option<S> => ({
	label,
	title,
	reason: `Option ${label} fits the values Calm and Grounded, and keeps the brand's quiet voice; it gives up some loudness.`,
	value
});

const VOICE = (headline: string) => ({
	traits: [
		{ trait: 'Direct', description: 'Says the point first, in short sentences, without filler.' },
		{ trait: 'Warm', description: 'Speaks to one person, as a neighbour would.' },
		{ trait: 'Exact', description: 'Names numbers and places instead of adjectives.' }
	],
	samples: { headline, body: 'Four loaves, three days each, flour from one mill. When it is gone, it is gone.', button: 'See today' }
});

/** A brand with options open for every step, the way a person would see each step in turn. */
function withOptions(draft: Draft): Draft {
	draft.candidates = Array.from({ length: 9 }, (_, i) => ({
		value: `Value ${i + 1}`,
		meaning: 'What it means for this brand in one plain sentence a reader can check against the work.',
		keywords: ['quiet', 'exact', 'local']
	}));
	draft.options = {
		fonts: [option('A', 'Studio', FONT_SYSTEMS[0]), option('B', 'Editorial', FONT_SYSTEMS[5]), option('C', 'Friendly', FONT_SYSTEMS[9])],
		colors: [
			option('A', 'Moss', derivePalette({ anchor: '#4F6B3A', harmony: 'analogous', neutral: 'warm', distance: 'close' })),
			option('B', 'Rust', derivePalette({ anchor: '#B4472B', harmony: 'monochrome', neutral: 'warm', distance: 'between' })),
			option('C', 'Ink blue', derivePalette({ anchor: '#2F4FED', harmony: 'complementary', neutral: 'cool', distance: 'apart' }))
		],
		roundness: [option('A', 'Square', ROUNDNESS[0]), option('B', 'Medium', ROUNDNESS[2]), option('C', 'Very round', ROUNDNESS[4])],
		surface: SURFACES.map((surface, i) => option((['A', 'B', 'C'] as const)[i], surface.title, surface)),
		motion: MOTIONS.map((motion, i) => option((['A', 'B', 'C'] as const)[i], motion.title, motion)),
		voice: [option('A', 'Plain', VOICE('Bread, slowly.')), option('B', 'Warm', VOICE('Good morning, neighbour.')), option('C', 'Bold', VOICE('Three days. One loaf.'))],
		imagery: [
			option('A', 'Documentary', { summary: 'Natural-light photographs of hands at work, shot close.', attributes: ['natural light', 'candid', 'close crop'] }),
			option('B', 'Flat drawing', { summary: 'Flat line drawings of loaves and tools in two colours.', attributes: ['line', 'two colours', 'plain'] }),
			option('C', 'Still life', { summary: 'Dark still lifes of bread on stone, one light source.', attributes: ['low key', 'stone', 'single light'] })
		]
	};
	return draft;
}

const PAGES = ['brand', 'values', 'fonts', 'colors', 'roundness', 'surface', 'motion', 'voice', 'imagery'] as const;
const VISUAL = new Set(['fonts', 'colors', 'roundness', 'surface', 'motion', 'brand']);
const out = process.env.PREVIEW_OUT;
if (out) mkdirSync(out, { recursive: true });

/** The brand's own face from files, as the font adopter leaves it. */
const ownFace: FontFace = {
	family: 'Lumen Serif',
	weights: [600],
	fallback: 'ui-serif, Georgia, serif',
	source: 'files',
	files: [{ url: '/sources/font-a/lumen-serif.woff2', weight: '600', style: 'normal' }]
};

describe('compact previews', () => {
	// The logo of the fixture is looked up in the store.
	cpSync('fixtures/fresh', data.dir, { recursive: true });

	for (const page of PAGES)
		it(`${page}: small, without scripts, both modes where it is about the look`, async () => {
			const html = await compactPreview(withOptions(fresh()), page);
			if (out) writeFileSync(path.join(out, `halde-${page}.html`), html);
			const size = Buffer.byteLength(html);
			expect(size).toBeLessThan(15_000);
			expect(html).toMatch(/^<!doctype html>/);
			expect(html).not.toMatch(/<script|\son[a-z]+=|javascript:|@import|@font-face/i);
			expect(html).not.toContain('oklch(');
			if (VISUAL.has(page)) {
				expect(html).toContain('<p class="t">light</p>');
				expect(html).toContain('<p class="t">dark</p>');
			}
			if (page !== 'brand' && page !== 'values') for (const label of ['A', 'B', 'C']) expect(html).toContain(`<span class="n">${label}</span>`);
		});

	it('names a face from files and falls back, loading only faces on Google Fonts', async () => {
		const draft = withOptions(fresh());
		draft.options.fonts![0] = option('A', 'As on the site', { ...FONT_SYSTEMS[1], id: 'captured', heading: ownFace });
		const html = await compactPreview(draft, 'fonts');
		if (out) writeFileSync(path.join(out, 'own-face-fonts.html'), html);
		expect(html).toContain('<b>Lumen Serif</b> (the brand’s own font files; not loaded here, so shown in ui-serif)');
		expect(html).toContain('"Lumen Serif",ui-serif,Georgia,serif');
		expect(html).not.toContain('Lumen+Serif');
		expect(html).not.toContain('/sources/');
		expect(html).toContain('fonts.googleapis.com/css2?family=');
	});

	it('escapes what came from the brand and keeps captured CSS values out of the style block when they are not plain', async () => {
		const draft = withOptions(fresh());
		draft.name = 'Bad <b>&</b> "name"';
		draft.options.roundness![0] = option('A', '<img src=x onerror=alert(1)>', { ...ROUNDNESS[0], radius: '1rem}</style><script>' });
		const html = await compactPreview(draft, 'roundness');
		expect(html).toContain('Bad &lt;b&gt;&amp;&lt;/b&gt; &quot;name&quot;');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
		expect(html).not.toMatch(/<script|<img/);
	});

	it('says there is nothing to show for a step without options', async () => {
		const draft = fresh();
		expect(missing(draft, 'fonts')).toMatch(/Nothing is on the table for fonts/);
		await expect(compactPreview(draft, 'values')).rejects.toThrow(/Nothing is on the table for values/);
		expect(missing(draft, 'brand')).toBeUndefined();
	});
});

describe('contact sheets', () => {
	for (const step of ['colors', 'roundness', 'surface'] as const)
		it(`${step}: a PNG of the three options`, () => {
			const [sheet] = contactSheet(withOptions(fresh()), step);
			expect(sheet.mimeType).toBe('image/png');
			const bytes = Buffer.from(sheet.data, 'base64');
			if (out) writeFileSync(path.join(out, `sheet-${step}.png`), bytes);
			expect(bytes.subarray(1, 4).toString()).toBe('PNG');
			expect(bytes.length).toBeLessThan(80_000);
		});

	it('has no sheet for steps a picture without a browser cannot show', () => {
		for (const step of ['fonts', 'motion', 'voice', 'imagery'] as const) expect(contactSheet(withOptions(fresh()), step)).toEqual([]);
		expect(contactSheet(fresh(), 'colors')).toEqual([]);
	});
});
