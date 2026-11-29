import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { briefText, hexOf, imagePrompt, mediaOf, photoBrief, readableName, sizeOf } from './media.ts';

const halde = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const source = (over: Partial<Source>): Source => ({
	id: 'website-1',
	kind: 'website',
	name: 'example.com',
	addedAt: '2026-11-28T10:00:00Z',
	status: 'read',
	...over
});

describe('mediaOf', () => {
	it('lists uploads first, then what was found, each file once', () => {
		const items = mediaOf([
			source({
				extract: {
					summary: '',
					notes: [],
					images: [
						{ file: 'images/hero.jpg', width: 1600, height: 900, alt: 'A loaf on a board' },
						{ file: 'images/hero.jpg', width: 1600, height: 900 },
						{ file: 'images/not-a-picture.pdf', width: 1, height: 1 }
					],
					videos: [{ file: 'films/bake.webm', poster: 'films/bake.png', seconds: 42 }]
				}
			}),
			source({
				id: 'image-2',
				kind: 'image',
				name: 'oven_morning.png',
				file: { name: 'oven_morning.png', type: 'image/png', size: 10, path: 'oven_morning.png' },
				extract: { summary: '', notes: [], images: [{ file: 'oven_morning.png', width: 800, height: 600 }] }
			})
		]);
		expect(items.map((item) => item.key)).toEqual(['image-2/oven_morning.png', 'website-1/images/hero.jpg', 'website-1/films/bake.webm']);
		const [upload, hero, film] = items;
		expect(upload).toMatchObject({ uploaded: true, width: 800, height: 600, title: 'oven morning', download: 'oven_morning.png', src: '/sources/image-2/oven_morning.png' });
		expect(hero).toMatchObject({ kind: 'image', title: 'A loaf on a board', uploaded: false, download: 'hero.jpg' });
		expect(film).toMatchObject({ kind: 'video', poster: '/sources/website-1/films/bake.png', seconds: 42 });
	});

	it('keeps an uploaded picture whose reading failed, and ignores what an unread source claims', () => {
		const items = mediaOf([
			source({ id: 'video-1', kind: 'video', name: 'film.mp4', status: 'failed', error: 'no', file: { name: 'film.mp4', type: 'video/mp4', size: 1, path: 'film.mp4' } }),
			source({ status: 'reading', extract: { summary: '', notes: [], images: [{ file: 'a.png', width: 1, height: 1 }] } }),
			source({ id: 'logo-1', kind: 'logo', name: 'logo.svg', file: { name: 'logo.svg', type: 'image/svg+xml', size: 1, path: 'logo.svg' } })
		]);
		expect(items.map((item) => item.key)).toEqual(['video-1/film.mp4']);
	});

	it('carries the preview of a picture, and never shows the preview as a picture of its own', () => {
		const items = mediaOf([
			source({
				id: 'image-3',
				kind: 'image',
				name: 'loaf.jpg',
				file: { name: 'loaf.jpg', type: 'image/jpeg', size: 10, path: 'loaf.jpg' },
				extract: {
					summary: '',
					notes: [],
					images: [
						{ file: 'loaf.jpg', width: 3000, height: 2000, preview: 'preview.webp' },
						{ file: 'preview.webp', width: 480, height: 320 }
					]
				}
			})
		]);
		expect(items.map((item) => item.key)).toEqual(['image-3/loaf.jpg']);
		expect(items[0].preview).toBe('/sources/image-3/preview.webp');
	});

	it('is empty for a brand without sources', () => {
		expect(mediaOf([])).toEqual([]);
	});
});

describe('captions', () => {
	it('says size and length', () => {
		expect(sizeOf({ width: 1920, height: 1080, seconds: 62.4 })).toBe('1920 × 1080 · 1:02');
		expect(sizeOf({})).toBe('');
		expect(readableName('photos/hero-loaf_2.jpg')).toBe('hero loaf 2');
	});
	it('turns theme colours into hex', () => {
		expect(hexOf('oklch(1 0 0)')).toBe('#FFFFFF');
		expect(hexOf('nonsense')).toBeUndefined();
	});
});

describe('prompt and brief', () => {
	it('builds the prompt from the decided imagery, colours and personality', () => {
		const prompt = imagePrompt(halde, '4:5')!;
		expect(prompt.startsWith(halde.chosen.imagery!.summary)).toBe(true);
		expect(prompt).toContain('single object, side light, patina, warm grey ground and service tag');
		expect(prompt).toMatch(/#[0-9A-F]{6} as the one accent colour/);
		expect(prompt).toContain('dry-humoured');
		expect(prompt).toContain('No text, lettering, logos or watermarks');
		expect(prompt.endsWith('Aspect ratio 4:5.')).toBe(true);
	});

	it('says nothing while the imagery is not decided', () => {
		const open = { ...halde, chosen: { ...halde.chosen, imagery: undefined } };
		expect(imagePrompt(open)).toBeUndefined();
		expect(photoBrief(open)).toBeUndefined();
	});

	it('leaves out what the brand has not said', () => {
		const bare: Draft = { ...halde, strategy: {}, idea: '', chosen: { imagery: halde.chosen.imagery } };
		const parts = photoBrief(bare)!;
		expect(parts.map((part) => part.title)).toEqual(['The style', 'Every picture has', 'Deliver']);
		expect(imagePrompt(bare)).not.toContain('accent');
	});

	it('keeps the ground the style names, in the brief as in the prompt', () => {
		const colour = photoBrief(halde)!.find((part) => part.title === 'Colour')!.lines.join(' ');
		expect(halde.chosen.imagery!.summary).toContain('warm-grey ground');
		expect(colour).not.toContain('Grounds and surfaces near');
		expect(colour).toMatch(/^Darks near #[0-9A-F]{6}\./);
		const plain: Draft = { ...halde, chosen: { ...halde.chosen, imagery: { summary: 'Hands at work, close up.', attributes: ['daylight'] } } };
		expect(photoBrief(plain)!.find((part) => part.title === 'Colour')!.lines[0]).toMatch(/^Grounds and surfaces near #/);
	});

	it('writes the brief as text', () => {
		const text = briefText('Halde', photoBrief(halde)!);
		expect(text.startsWith('Picture brief: Halde\n\nAbout Halde\n')).toBe(true);
		expect(text).toContain('\n- patina\n');
	});
});
