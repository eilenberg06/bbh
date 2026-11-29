import { describe, expect, it } from 'vitest';
import { TEST_BRAND, enterBrand, inBrand } from '#lib/server/brands/test-support.ts';
import { announceChange } from '../../draft.ts';
import type { Draft } from '#lib/brand.ts';
import { CHAPTERS, pagesFrom, pagesParam, scaleFrom } from '../../../../routes/kit/print/chapters.ts';
import type { ExportContext } from '../index.ts';
import { forget, keep } from './cache.ts';
import { assetBase } from '../../render.ts';
import { FOLDERS, readme, type Left, type Packed } from './zip.ts';

enterBrand();

/** The small parts of the brand kit export: the print page's address, the cache, where Chromium goes, the zip's README. */

describe('the print page address', () => {
	it('reads the page of each chapter, and leaves out what is not a page number', () => {
		expect(pagesFrom('3,6,11,20,27,30,32,35', CHAPTERS.length)).toEqual([3, 6, 11, 20, 27, 30, 32, 35]);
		expect(pagesFrom('3,,x,-1,2.5,99999', 8)).toEqual([3, null, null, null, null, null, null, null]);
		expect(pagesFrom(null, 2)).toEqual([null, null]);
		expect(pagesParam([3, null, 9])).toBe('3,,9');
	});

	it('takes a print scale between a half and one, and one otherwise', () => {
		expect(scaleFrom('0.8')).toBe(0.8);
		expect(scaleFrom(null)).toBe(1);
		expect(scaleFrom('0.1')).toBe(1);
		expect(scaleFrom('2')).toBe(1);
		expect(scaleFrom('NaN')).toBe(1);
	});
});

describe('keep', () => {
	it('makes one at a time and hands the same result to everyone who asks meanwhile', async () => {
		forget();
		let made = 0;
		const make = async () => {
			made++;
			await new Promise((resolve) => setTimeout(resolve, 20));
			return made;
		};
		const [a, b] = await Promise.all([keep('test-a', make), keep('test-a', make)]);
		expect([a, b, made]).toEqual([1, 1, 1]);
		expect(await keep('test-a', make)).toBe(1);
	});

	it('makes it anew after a change, but only once the one before has finished', async () => {
		forget();
		const log: string[] = [];
		const slow = (name: string, ms: number) => async () => {
			log.push(`start ${name}`);
			await new Promise((resolve) => setTimeout(resolve, ms));
			log.push(`end ${name}`);
			return name;
		};
		const first = keep('test-b', slow('first', 30));
		await new Promise((resolve) => setTimeout(resolve, 5));
		forget();
		const second = keep('test-b', slow('second', 5));
		expect(await Promise.all([first, second])).toEqual(['first', 'second']);
		expect(log).toEqual(['start first', 'end first', 'start second', 'end second']);
	});

	it('does not keep a failure', async () => {
		forget();
		let tries = 0;
		const flaky = async () => {
			tries++;
			if (tries === 1) throw new Error('no browser');
			return 'ok';
		};
		await expect(keep('test-c', flaky)).rejects.toThrow('no browser');
		expect(await keep('test-c', flaky)).toBe('ok');
	});
});

describe('assetBase', () => {
	it('uses the address itself on this machine', () => {
		expect(assetBase('http://localhost:5173')).toBe('http://localhost:5173');
		expect(assetBase('http://127.0.0.1:4000')).toBe('http://127.0.0.1:4000');
	});

	it('goes to the server on this machine behind a proxy', () => {
		expect(assetBase('https://brand.up.railway.app')).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
	});
});

describe('the zip README', () => {
	const context = { draft: { name: 'Halde' } as Draft, origin: 'https://brand.example' } as ExportContext;
	const packed: Packed[] = [
		{ file: 'brand-guidelines.pdf', group: 'kit', title: 'PDF', what: 'The guidelines on paper.', size: 1_900_000 },
		{ file: 'theme.json', group: 'theme', title: 'Theme', what: 'The theme.', install: 'npx shadcn@latest add {url}', size: 4200 },
		{ file: 'logo.svg', group: 'logo', title: 'Logo', what: 'The logo.', size: 400 }
	];
	const left: Left[] = [{ file: 'logo-animated.svg', title: 'Animated logo', why: 'no animation is approved yet.' }];
	const text = readme(context, packed, left, '2026-11-28T10:00:00.000Z');

	it('says where to start, how to install the theme, what is in each folder and what is missing', () => {
		expect(text).toContain('# Halde brand kit');
		expect(text).toContain(`\`${FOLDERS.kit}/brand-guidelines.pdf\`: the guidelines to read or print.`);
		expect(text).toContain('npx shadcn@latest add https://brand.example/b/test/brand/export/theme.json');
		expect(text).toContain('### Logo (`logo/`)');
		expect(text).toContain('- `brand-guidelines.pdf` (1.8 MB): The guidelines on paper.');
		expect(text).toContain('- `logo.svg` (400 B): The logo.');
		expect(text).toContain('- `logo-animated.svg`: no animation is approved yet.');
		expect(text).not.toContain('..');
	});
});

describe('keep, per brand', () => {
	const other = { ...TEST_BRAND, id: 'other', slug: 'other' };
	it("keeps each brand's files apart, and a change drops only that brand's", async () => {
		forget();
		const made: string[] = [];
		const make = (name: string) => async () => (made.push(name), name);
		expect(await keep('same-key', make('test'))).toBe('test');
		expect(await inBrand('', () => keep('same-key', make('other')), { brand: other })).toBe('other');
		// The other brand changes: this brand keeps its file, the other makes its anew.
		inBrand('', () => announceChange(), { brand: other });
		expect(await keep('same-key', make('test again'))).toBe('test');
		expect(await inBrand('', () => keep('same-key', make('other again')), { brand: other })).toBe('other again');
		expect(made).toEqual(['test', 'other', 'other again']);
	});
});
