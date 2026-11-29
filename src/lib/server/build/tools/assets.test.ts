import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import type { Source } from '#lib/intake.ts';
import { assetsText, sourceAssets } from './assets.ts';

enterBrand();

const ORIGIN = 'http://localhost:5173';
const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const logo = (file: string, unavailable?: string): ExportEntry => ({
	file,
	title: file,
	what: file,
	group: 'logo',
	href: `/brand/export/${file}`,
	...(unavailable ? { unavailable } : {})
});

const site: Source = {
	id: 'website-1',
	kind: 'website',
	name: 'example.test',
	addedAt: '',
	status: 'read',
	extract: {
		summary: '',
		notes: [],
		logos: [{ file: 'logos/logo.svg', kind: 'wordmark', format: 'svg', width: 120, height: 40 }],
		images: [{ file: 'images/hero image.jpg', width: 1600, height: 900, alt: 'Bread on a board' }]
	}
};
const upload: Source = {
	id: 'image-2',
	kind: 'image',
	name: 'team.png',
	addedAt: '',
	status: 'failed',
	file: { name: 'team.png', type: 'image/png', size: 10, path: 'team.png' }
};

describe('sourceAssets', () => {
	it('lists logos, pictures and uploads with their addresses', () => {
		const found = sourceAssets([site, upload], ORIGIN);
		expect(found.map((a) => [a.name, a.kind])).toEqual([
			['website-1/logos/logo.svg', 'logo'],
			['website-1/images/hero image.jpg', 'picture'],
			['image-2/team.png', 'picture']
		]);
		expect(found[1].url).toBe(`${ORIGIN}/b/test/sources/website-1/images/hero%20image.jpg`);
		expect(found[1].note).toContain('"Bread on a board"');
		expect(found[2].note).toContain('could not be read');
	});
});

describe('assetsText', () => {
	it('gives each logo with its address and what is missing', () => {
		const text = assetsText(fresh(), [logo('logo.svg'), logo('logo-on-dark.svg'), logo('logo-animated.svg', 'no animation')], [], ORIGIN);
		expect(text).toContain(`- logo.svg: ${ORIGIN}/b/test/brand/export/logo.svg`);
		expect(text).toContain('Not available yet:\n- logo-animated.svg: no animation.');
		const more = assetsText(fresh(), [logo('logo.svg'), logo('logo-on-light.svg'), logo('logo-on-primary.svg', 'the logo does not read on the brand colour.')], [], ORIGIN);
		expect(more).toContain(`- logo-on-light.svg: ${ORIGIN}/b/test/brand/export/logo-on-light.svg — The logo checked against the light page`);
		expect(more).toContain('- logo-on-primary.svg: the logo does not read on the brand colour.');
		expect(text).toContain('class="hidden dark:block"');
		expect(text).toContain('leave a marked placeholder in this style: Studio photographs');
	});

	it('says what to do without a logo', () => {
		const text = assetsText(fresh(), [], sourceAssets([site], ORIGIN), ORIGIN);
		expect(text).toContain('No logo file yet. Set the name "Halde" as text in font-heading');
		expect(text).toContain('## Pictures from the brand’s own material');
	});
});
