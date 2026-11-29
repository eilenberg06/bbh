// The brand as the public kit shows it: what of the draft and the sources a visitor sees, and which files.
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { inBrand } from '#lib/server/brands/test-support.ts';
import { newDraft } from './draft.ts';
import { exportDraft, publicDraft, publicFiles, publicSources, quotedOnly, viewer } from './public-view.ts';

const SECRET = 'MARKER-7f3a the depot in Leipzig closes in March.';
const QUOTE = 'Say loaf, not product.';

function draft(): Draft {
	const d = newDraft('Halde', 'Tools by the month.', `${SECRET} ${QUOTE}`);
	d.candidates = [{ value: 'Care', meaning: 'We service every tool.' }] as Draft['candidates'];
	d.stale = ['colors'];
	d.accepted = ['finding-1'];
	d.published = { at: '2026-11-01T00:00:00.000Z' };
	return d;
}

const read = { status: 'read' as const, addedAt: '2026-01-01' };
const sources: Source[] = [
	{
		id: 'pdf-1',
		kind: 'pdf',
		name: 'guidelines.pdf',
		...read,
		file: { name: 'guidelines.pdf', type: 'application/pdf', size: 10, path: 'guidelines.pdf' },
		extract: {
			summary: `Read ${SECRET}`,
			text: `${SECRET}\n${QUOTE}`,
			colors: [{ hex: '#ff0000', share: 0.4, where: 'page 2' }],
			fonts: [{ family: 'Halde Sans', weights: [400], where: 'body', file: 'fonts/halde.woff2' }],
			images: [{ file: 'img/cut-1.png', width: 800, height: 600 }],
			pages: [{ file: 'pages/page-1.png', width: 800, height: 1100 }],
			logos: [{ file: 'logo-1.svg', kind: 'mark', format: 'svg' }],
			notes: [SECRET]
		}
	},
	{ id: 'text-1', kind: 'text', name: SECRET.slice(0, 30), ...read, text: SECRET, extract: { summary: '', text: SECRET, notes: [] } },
	{
		id: 'image-1',
		kind: 'image',
		name: 'hero.jpg',
		...read,
		file: { name: 'hero.jpg', type: 'image/jpeg', size: 10, path: 'hero.jpg' },
		extract: { summary: '', images: [{ file: 'hero.jpg', width: 1600, height: 900, preview: 'hero-small.jpg' }], notes: [] }
	},
	{
		id: 'site-1',
		kind: 'website',
		name: 'halde.example',
		...read,
		url: 'https://halde.example',
		captureId: 'halde-1',
		extract: { summary: '', text: SECRET, images: [{ file: 'img/team.jpg', width: 1200, height: 800 }], videos: [{ file: 'film.mp4', poster: 'film.jpg' }], notes: [] }
	}
];

describe('the public draft', () => {
	it('keeps what the kit shows and drops what is behind it', () => {
		const shown = publicDraft(draft());
		expect(JSON.stringify(shown)).not.toContain('MARKER-7f3a');
		expect(shown.material).toBe(QUOTE);
		expect(shown.candidates).toEqual([]);
		expect(shown.stale).toEqual([]);
		expect(shown.options).toEqual({});
		expect(shown.accepted).toBeUndefined();
		expect(shown.idea).toBe('Tools by the month.');
		expect(shown.published).toEqual({ at: '2026-11-01T00:00:00.000Z' });
	});

	it('never names the member who signed off or accepted a finding', () => {
		const signed = { by: 'person' as const, account: 'mara@halde.example', how: 'in the studio by mara@halde.example', at: '2026-11-01T00:00:00.000Z' };
		const shown = publicDraft({ ...draft(), published: { at: '2026-11-01T00:00:00.000Z', signed }, accepted: ['x'], acceptedBy: { x: signed } });
		expect(JSON.stringify(shown)).not.toContain('mara@halde.example');
		expect(shown.published).toEqual({ at: '2026-11-01T00:00:00.000Z' });
		expect(shown.acceptedBy).toBeUndefined();
	});
});

describe('the public sources', () => {
	const shown = publicSources(sources);

	it('carry no words beyond the quoted ones, and nothing of a document but its values', () => {
		expect(JSON.stringify(shown)).not.toContain('MARKER-7f3a');
		const pdf = shown.find((source) => source.id === 'pdf-1')!;
		expect(pdf.file).toBeUndefined();
		expect(pdf.extract?.text).toBe(QUOTE);
		expect(pdf.extract?.colors).toHaveLength(1);
		expect(pdf.extract?.images).toBeUndefined();
		expect(pdf.extract?.logos).toBeUndefined();
		expect(pdf.extract?.fonts?.[0].file).toBeUndefined();
		const text = shown.find((source) => source.id === 'text-1')!;
		expect(text.name).toBe('Text');
		expect(text.text).toBeUndefined();
		const site = shown.find((source) => source.id === 'site-1')!;
		expect(site.url).toBe('https://halde.example');
		expect(site.captureId).toBeUndefined();
	});

	it('quote only the sentences that say which words to use', () => {
		expect(quotedOnly(`${SECRET} ${QUOTE}`)).toBe(QUOTE);
		expect(quotedOnly(SECRET)).toBe('');
		expect(quotedOnly(undefined)).toBe('');
	});
});

describe('the public files', () => {
	it('are the pictures, films and fonts the kit shows, never what came out of a document', () => {
		const files = inBrand('', () => publicFiles(null, sources));
		expect([...files].sort()).toEqual(
			['/sources/image-1/hero.jpg', '/sources/image-1/hero-small.jpg', '/sources/site-1/img/team.jpg', '/sources/site-1/film.mp4', '/sources/site-1/film.jpg'].sort()
		);
	});

	it("include a document's font file when the brand's look uses it", () => {
		const d = draft();
		const look = { family: 'Halde Sans', source: 'files', weights: [400], files: [{ url: '/sources/pdf-1/fonts/halde.woff2', weight: '400', style: 'normal' }] };
		d.chosen.fonts = { id: 'x', heading: look, body: look, mono: look } as unknown as Draft['chosen']['fonts'];
		expect(publicFiles(d, sources).has('/sources/pdf-1/fonts/halde.woff2')).toBe(true);
	});
});

describe('the viewer', () => {
	it('is the public only for a request let in because the brand is published', () => {
		expect(inBrand('', viewer, { access: 'public' })).toBe('public');
		expect(inBrand('', viewer, { access: 'admin' })).toBe('admin');
		expect(inBrand('', viewer, { access: 'member' })).toBe('member');
		expect(inBrand('', viewer, { access: 'mcp-build' })).toBe('member');
		expect(viewer()).toBe('member');
	});
});

describe('the draft an export carries', () => {
	const COMPETITOR = 'MARKER-c0mp Hilti Fleet';
	const decided = (): Draft => {
		const d = draft();
		d.strategy = { ...d.strategy, competitors: [{ name: COMPETITOR, colors: 'red', note: 'loud' }] };
		d.reasons = {
			colors: { title: 'Moss', reason: `Moss carries the wool. It is calmer than option A. Your neighbours know it. Unlike ${COMPETITOR}, it is quiet.` }
		};
		return d;
	};

	it('drops comparisons with options and the second person for everyone', () => {
		const team = inBrand('', () => exportDraft(decided()), { access: 'member' });
		expect(team.reasons.colors?.reason).toBe(`Moss carries the wool. Unlike ${COMPETITOR}, it is quiet.`);
		expect(team.strategy.competitors?.[0].name).toBe(COMPETITOR);
		expect(team.material).toContain('MARKER-7f3a');
	});

	it('gives the public no competitors, no assistant talk about them and nothing behind the kit, through brand.json too', async () => {
		const { brandJson } = await import('./export.ts');
		const shown = inBrand('', () => exportDraft(decided()), { access: 'public' });
		const file = JSON.stringify(inBrand('', () => brandJson(shown, 'https://brand.example'), { access: 'public' }));
		for (const text of [JSON.stringify(shown), file]) {
			expect(text).not.toContain('MARKER-c0mp');
			expect(text).not.toContain('MARKER-7f3a');
			expect(text).not.toContain('option A');
			expect(text).not.toMatch(/\byour\b/i);
		}
	});
});
