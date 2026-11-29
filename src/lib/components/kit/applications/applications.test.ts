import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import type { Source } from '#lib/intake.ts';
import { lookOf } from '#lib/theme.ts';
import { typeScale } from '#lib/components/kit/typography/scale.ts';
import {
	APPLICATIONS,
	logosOf,
	parsePngFile,
	picturesOf,
	pixels,
	pngFile,
	signatureHtml,
	slug,
	stepFor,
	svgShape,
	typeAt,
	wordsOf
} from './applications.ts';

const draft = (patch: Partial<Draft> = {}): Draft => ({
	name: 'Lumen & Rye',
	idea: '',
	material: '',
	createdAt: '2026-11-01T00:00:00Z',
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: [],
	...patch
});

const website: Source = {
	id: 'w1',
	kind: 'website',
	name: 'lumenandrye.example',
	addedAt: '',
	status: 'read',
	url: 'https://www.lumenandrye.example/',
	extract: {
		summary: '',
		notes: [],
		facts: { tagline: 'Slow bread, baked before sunrise.', description: 'A bakery in Berlin. Four loaves, three days each, flour from one mill.' },
		images: [
			{ file: 'img/small.jpg', width: 200, height: 200 },
			{ file: 'img/hero.jpg', width: 1600, height: 900, alt: 'A loaf on the board' }
		]
	}
};
const leaflet: Source = {
	id: 't1',
	kind: 'text',
	name: 'About us',
	addedAt: '',
	status: 'read',
	text: 'We sell from seven until the bread is gone. Our rust red is #B4472B. Other bakeries: Sironi, Zeit. We are not a chain and do not want to become one.',
	extract: { summary: '', notes: [] }
};

describe('sizes and files', () => {
	it('gives every piece a real size and a PNG name that reads back', () => {
		expect(APPLICATIONS).toHaveLength(9);
		for (const app of APPLICATIONS) {
			expect(parsePngFile(pngFile(app.name))).toEqual({ app, mode: 'light' });
			expect(parsePngFile(pngFile(app.name, 'dark'))).toEqual({ app, mode: 'dark' });
		}
		expect(parsePngFile('applications/nothing.png')).toBeUndefined();
		expect(parsePngFile('applications/post.svg')).toBeUndefined();
	});

	it('renders the square post at 1080 and the business card at 300 dpi', () => {
		const at = (name: string) => pixels(APPLICATIONS.find((app) => app.name === name)!);
		expect(at('post')).toEqual({ width: 1080, height: 1080 });
		expect(at('story')).toEqual({ width: 1080, height: 1920 });
		expect(at('slide')).toEqual({ width: 1920, height: 1080 });
		expect(at('business-card')).toEqual({ width: 1004, height: 650 });
	});
});

describe('wordsOf', () => {
	it('takes the voice once it is decided, and the values as points', () => {
		const words = wordsOf(
			draft({
				chosen: {
					voice: { traits: [], samples: { headline: 'Your cellar is full enough.', body: 'Ours work.', button: 'Borrow properly' } },
					values: [{ value: 'Sturdy', meaning: 'Holds up.', keywords: [] }]
				}
			}),
			[]
		);
		expect(words).toMatchObject({ headline: 'Your cellar is full enough.', body: 'Ours work.', button: 'Borrow properly', points: [{ title: 'Sturdy', text: 'Holds up.' }] });
		expect(words.domain).toBeUndefined();
	});

	it('takes the material before the voice is decided, with sentences that stand alone as points', () => {
		const words = wordsOf(draft(), [website, leaflet]);
		expect(words.headline).toBe('Slow bread, baked before sunrise.');
		expect(words.tagline).toBeUndefined();
		expect(words.body).toContain('Four loaves');
		expect(words.domain).toBe('lumenandrye.example');
		expect(words.site).toBe('https://www.lumenandrye.example');
		expect(words.points.map((point) => point.text)).toEqual([
			'We sell from seven until the bread is gone.',
			'We are not a chain and do not want to become one.'
		]);
	});
});

describe('logos and pictures', () => {
	const exports = (files: string[]): ExportEntry[] => files.map((file) => ({ file, title: file, what: '', group: 'logo', href: `/brand/export/${file}` }));
	const look = lookOf(draft());

	it('puts the version made for a ground on it, and a tile where there is none', () => {
		const all = logosOf('data:logo', exports(['logo-on-dark.svg', 'logo-mono-white.svg', 'logo-mono-black.svg']), look, 'dark', { ratio: 1.5, text: false }, (p) => `/x${p}`);
		expect(all?.ground).toEqual({ src: '/x/brand/export/logo-on-dark.svg', tile: false });
		expect(all?.named).toBe(false);
		const none = logosOf('data:logo', [], look, 'dark', null, (p) => p);
		expect(none?.ground).toEqual({ src: 'data:logo', tile: true });
		expect(none?.brand.tile).toBe(true);
		expect(logosOf(null, [], look, 'light', null, (p) => p)).toBeNull();
	});

	it('takes the file the kit measured as readable, and tiles the logo on the other ground where none reads', () => {
		const read = logosOf('/logo.svg', [], look, 'light', null, (p) => p, { light: '/logo-mono-black.svg', dark: '/logo.svg' });
		expect(read?.ground).toEqual({ src: '/logo-mono-black.svg', tile: false });
		const lost = logosOf('/logo.svg', [], look, 'light', null, (p) => p, { light: null, dark: '/logo.svg' });
		expect(lost?.ground).toEqual({ src: '/logo.svg', tile: true, tileOn: 'dark' });
	});

	it('reads a lockup from lettering or width', () => {
		expect(svgShape('<svg viewBox="0 0 220 48"><text>Lumen</text></svg>')).toEqual({ ratio: 220 / 48, text: true });
		expect(svgShape('<svg width="1024" height="688"><path/></svg>')).toEqual({ ratio: 1024 / 688, text: false });
		expect(logosOf('d', [], look, 'light', { ratio: 3, text: false }, (p) => p)?.named).toBe(true);
	});

	it('lists large pictures only, the largest first', () => {
		expect(picturesOf([website], (p) => p)).toEqual([{ src: '/sources/w1/img/hero.jpg', alt: 'A loaf on the board', ratio: 1600 / 900 }]);
	});
});

describe('type at the size of a piece', () => {
	const scale = typeScale(lookOf(draft()).fonts);
	it('grows every step by the same factor', () => {
		const body = typeAt(scale, 'body', 40);
		expect(body).toContain('font-size:40px');
		expect(typeAt(scale, 'h1', 32)).toContain(`font-size:${Math.round(scale.steps[1].px * 2 * 10) / 10}px`);
		expect(typeAt(scale, 'h1', 32)).toContain('var(--font-heading)');
	});
	it('steps down for long lines', () => {
		expect(stepFor('Short.', ['display', 'h1'], [20])).toBe('display');
		expect(stepFor('A much longer line than twenty letters.', ['display', 'h1'], [20])).toBe('h1');
	});
});

describe('signatureHtml', () => {
	it('is one table with hex colours, escaped words and the website', () => {
		const words = wordsOf(draft({ name: 'A <b>' }), [website]);
		const html = signatureHtml({ name: 'A <b>', words, look: lookOf(draft()), logoUrl: 'https://x/brand/export/logo.png', named: false });
		expect(html.startsWith('<table')).toBe(true);
		expect(html).toContain('A &lt;b&gt;');
		expect(html).toContain('href="https://www.lumenandrye.example"');
		expect(html).not.toContain('oklch');
		expect(html).toMatch(/#[0-9A-F]{6}/);
	});
});

describe('file names', () => {
	it('spells the brand as every other export does', async () => {
		const { slug: exportSlug } = await import('#lib/server/exports/slug.ts');
		for (const name of ['Rocket & Code', 'Bäckerei Straße', 'Lumen & Rye', 'Werkzeugverleihgenossenschaft Kreuzberg!', '***'])
			expect(slug(name)).toBe(exportSlug(name));
		expect(slug('Rocket & Code')).toBe('rocket-and-code');
	});
});
