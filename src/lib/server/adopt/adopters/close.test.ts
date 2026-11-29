/**
 * The closing round's fixes to adoption, each as seen on the real brands: imagery that falls back
 * when the model found nothing, a lone reading that is decided, family names in their own casing,
 * a dark-first brand described dark first, and a tall logo rendered at a small size.
 */
import { readFileSync } from 'node:fs';
import { formatHex, parse } from 'culori';
import { describe, expect, it, vi } from 'vitest';
import type { Brand } from '#lib/brand-json.ts';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { CAPTURE_DIR } from '#lib/existing-fixture.ts';
import { readColors } from '../colors/reading.ts';
import { logoShares } from '../colors/seen.ts';
import { cleanFamily } from '../fonts/read.ts';
import { decides, type Evidence } from '../index.ts';
import type { ModelReading } from '../words/prompt.ts';

// The model answered, but said nothing about the pictures (basis none), as it did for telli and Linear.
vi.mock('../words/read.ts', async (original) => {
	const actual = await original<typeof import('../words/read.ts')>();
	const { buildCorpus } = await import('../words/corpus.ts');
	return {
		...actual,
		readWords: async (evidence: Evidence) => ({
			corpus: buildCorpus(evidence),
			model: { imagery: { basis: 'none', summary: '', attributes: [], quotes: [], sources: [] }, voice: { basis: 'none' } } as unknown as ModelReading
		})
	};
});

const { adopters } = await import('./words.ts');

const website: Source = { id: 'web', kind: 'website', name: 'telli.example', addedAt: '', status: 'read', extract: { summary: '', notes: [] } };

function capturedEvidence(imagery: boolean): Evidence {
	const brand = JSON.parse(readFileSync(`${CAPTURE_DIR}/brand.json`, 'utf8')) as Brand;
	brand.imagery = imagery
		? {
				id: 'imagery',
				role: 'imagery',
				source: 'observed',
				confidence: 0.6,
				evidence: [],
				value: { summary: 'Warm, sunlit photographs of people on calls, soft pastel gradients behind them.', attributes: ['warm light', 'people', 'pastel gradients', 'candid'] }
			}
		: null;
	return {
		draft: { name: 'telli', chosen: {}, options: {}, strategy: {}, candidates: [] } as unknown as Draft,
		sources: [website],
		extracts: [{ source: website, extract: { summary: '', notes: [], images: [{ file: 'a.jpg', width: 1200, height: 800, alt: 'Two people on a hill' }] } }],
		captured: { brand, source: website, captureId: 'test', dir: CAPTURE_DIR }
	};
}

describe('imagery when the model found nothing', () => {
	const imagery = adopters.find((adopter) => adopter.area === 'imagery')!;

	it("falls back to the capture's reading of the screenshots", async () => {
		const reading = (await imagery.read(capturedEvidence(true))) as { value: { summary: string } } | undefined;
		expect(reading?.value.summary).toContain('sunlit photographs');
	});

	it('then to the pictures as measured', async () => {
		const reading = (await imagery.read(capturedEvidence(false))) as { title: string } | undefined;
		expect(reading?.title).toBe("telli's own photography");
	});
});

describe('what is decided at once', () => {
	it('a lone reading is decided; options only when there is a second real one', () => {
		expect(decides({})).toBe(true);
		expect(decides({ alternatives: [] })).toBe(true);
		// Presets alone are no choice; another reading of the material is.
		expect(decides({ alternatives: [{ title: 'B', reason: '', value: {} as never }] })).toBe(true);
		expect(decides({ alternatives: [{ title: 'B', reason: '', value: {} as never, real: true }] })).toBe(false);
	});
});

describe('family names', () => {
	it('shows a family a stylesheet wrote in lower case in title case, and keeps a cased one', () => {
		expect(cleanFamily('proxima nova')).toBe('Proxima Nova');
		expect(cleanFamily('"duolingo sans"')).toBe('Duolingo Sans');
		expect(cleanFamily('FF Meta')).toBe('FF Meta');
	});
});

describe('a dark-first brand', () => {
	it('is described dark sheet first, with the light one derived', () => {
		const brand = JSON.parse(readFileSync(`${CAPTURE_DIR}/brand.json`, 'utf8')) as Brand;
		const color = (hex: string, share: number, usage: { background?: number; text?: number }, role: string) => ({
			id: hex,
			role,
			source: 'observed' as const,
			confidence: 0.9,
			evidence: [],
			value: { hex, share, family: '', usage: { background: 0, text: 0, border: 0, graphic: 0, ...usage } }
		});
		brand.colors = [color('#08090A', 0.77, { background: 0.74 }, 'background'), color('#F7F8F8', 0.011, { text: 0.011 }, 'text'), color('#5E6AD2', 0.02, { background: 0.02 }, 'primary')];
		brand.cssVariables = [];
		brand.conflicts = [];
		brand.logos = [];
		brand.components.card = null;
		brand.components.buttons = [];
		const reading = readColors({ draft: {} as Draft, sources: [website], extracts: [], captured: { brand, source: website, captureId: 't', dir: CAPTURE_DIR } })!;
		expect(reading.value.ownMode).toBe('dark');
		// Its own colour stays its own in its own mode, with white text on it.
		expect(formatHex(parse(reading.value.dark.primary))!.toUpperCase()).toBe('#5E6AD2');
		// No button was measured here, so the text is the system's near-white, not near-black.
		expect(formatHex(parse(reading.value.dark['primary-foreground']))!.toUpperCase()).toMatch(/^#F[0-9A-F]F[0-9A-F]F[0-9A-F]$/);
		expect(reading.reason).toContain('Its own mode is dark: the page is near-black #08090A with');
		expect(reading.reason).toContain('light mode is derived from it');
		expect(reading.reason).not.toMatch(/The page is white/);
	});
});

describe('a logo far taller than wide', () => {
	it('is rendered by its longer side, not at a width that makes it thousands of pixels tall', () => {
		const tall = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#5E6AD2"/></svg>`;
		const started = Date.now();
		// Fitted by width this would be 96 by 9,600,000 pixels, close to 4 GB.
		expect(() => logoShares(tall(10, 1_000_000))).not.toThrow();
		expect(logoShares(tall(1000, 30_000)).get('#5E6AD2')).toBeGreaterThan(0.5);
		expect(Date.now() - started).toBeLessThan(2000);
	});
});
