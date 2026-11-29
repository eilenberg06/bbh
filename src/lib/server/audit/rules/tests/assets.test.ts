// Tests of the asset and source rules (../assets.ts) on the Halde brand, the bakery fixture and made-up sources.
// They live in this folder because the audit loads every .ts file directly in rules/ as a rule.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Draft } from '#lib/brand.ts';
import type { Extract, Source } from '#lib/intake.ts';
import type { AuditContext } from '../../index.ts';
import { rules } from '../assets.ts';
import { CAPTURE_DIR, LOGO_ID, TEXT_ID, WEBSITE_ID } from '#lib/existing-fixture.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const bakerySources = () => JSON.parse(readFileSync('fixtures/existing/sources.json', 'utf8')) as Source[];
const captured = () => JSON.parse(readFileSync(`${CAPTURE_DIR}/brand.json`, 'utf8')) as Brand;

/** The bakery after adoption: what the fixture's sources would give, decided from the site and the leaflet, the logo from its upload. */
function adopted(): Draft {
	const draft: Draft = { ...fresh(), name: 'Lumen & Rye', path: 'existing' };
	const origin = { from: 'captured' as const, sources: [WEBSITE_ID, TEXT_ID], confidence: 0.9 };
	draft.origins = { colors: origin, fonts: origin, imagery: origin, logo: { from: 'captured', sources: [LOGO_ID], confidence: 0.9 } };
	return draft;
}

/** The bakery's sources with the logo upload as it was before logos could be read: failed. */
const withFailedLogo = () =>
	bakerySources().map((source): Source => {
		if (source.id !== LOGO_ID) return source;
		const { extract: _extract, ...rest } = source;
		return { ...rest, status: 'failed', error: 'This server cannot read a logo source yet.' };
	});

function contextOf(draft: Draft, sources: Source[], captured?: Brand): AuditContext {
	const read = sources.filter((source) => source.status === 'read' && source.extract);
	return { draft, sources, extracts: read.map((source) => ({ source, extract: source.extract! })), captured };
}

async function run(context: AuditContext): Promise<Finding[]> {
	const found: Finding[] = [];
	for (const rule of rules) found.push(...(await rule.check(context)));
	return found;
}

const ids = (findings: Finding[]) => findings.map((finding) => finding.id).sort();

const file = (id: string, kind: Source['kind'], name: string, type: string, part: Partial<Source> = {}, extract?: Partial<Extract>): Source => ({
	id,
	kind,
	name,
	addedAt: '2026-11-28T00:00:00.000Z',
	status: 'read',
	file: { name, type, size: 1000, path: name },
	extract: { summary: '', notes: [], ...extract },
	...part
});

/** The tools an alternative may call, with the inputs they take. */
const TOOLS: Record<string, string[]> = { adopt_brand: ['name', 'redo'], read_source_again: ['id'], remove_source: ['id'] };

function expectCallable(findings: Finding[]) {
	for (const finding of findings)
		for (const alternative of finding.alternatives ?? [])
			if (alternative.action) {
				expect(Object.keys(TOOLS)).toContain(alternative.action.tool);
				for (const key of Object.keys(alternative.action.input)) expect(TOOLS[alternative.action.tool]).toContain(key);
			}
}

describe('the Halde brand (fresh, no sources)', () => {
	it('only remarks that the imagery has no picture yet', async () => {
		const findings = await run(contextOf(fresh(), []));
		expect(findings.map((finding) => [finding.id, finding.severity])).toEqual([['imagery-pictures', 'nice']]);
		expect(findings[0].detail).toContain('Studio photographs of single used tools');
	});
});

describe('the bakery (existing brand)', () => {
	it('reports the logo upload that failed, with ways to read it again or remove it', async () => {
		const findings = await run(contextOf(adopted(), withFailedLogo(), captured()));
		const failed = findings.find((finding) => finding.id === `source-failed:${LOGO_ID}`)!;
		expect(failed.severity).toBe('should');
		expect(failed.detail).toContain('This server cannot read a logo source yet.');
		expect(failed.detail).toContain('logo file');
		expect(failed.alternatives?.map((alternative) => alternative.action)).toEqual([
			{ tool: 'read_source_again', input: { id: LOGO_ID } },
			{ tool: 'remove_source', input: { id: LOGO_ID } }
		]);
		expectCallable(findings);
	});

	it('asks for pictures: the imagery was adopted and the site had none', async () => {
		const findings = await run(contextOf(adopted(), bakerySources(), captured()));
		expect(findings.find((finding) => finding.id === 'imagery-pictures')?.severity).toBe('should');
		expect(findings.every((finding) => finding.severity !== 'blocker')).toBe(true);
	});

	it('is satisfied with pictures from the site, or from an uploaded photo', async () => {
		const site = captured();
		site.assets.images = [{ id: 'img', value: { file: 'assets/a.jpg', src: 'https://x/a.jpg', alt: '', width: 800, height: 600 }, role: 'hero', source: 'observed', confidence: 1, evidence: [] } as unknown as Brand['assets']['images'][number]];
		expect(ids(await run(contextOf(adopted(), [], site)))).not.toContain('imagery-pictures');
		const photo = file('img-1', 'image', 'loaves.jpg', 'image/jpeg');
		expect(ids(await run(contextOf(adopted(), [photo])))).not.toContain('imagery-pictures');
	});

	it('says nothing about pictures while the imagery is not decided', async () => {
		const draft = adopted();
		delete draft.chosen.imagery;
		expect(ids(await run(contextOf(draft, [])))).toEqual([]);
	});
});

describe('sources being read', () => {
	it('lists a queued and a reading source', async () => {
		const sources = [
			file('pdf-1', 'pdf', 'guide.pdf', 'application/pdf', { status: 'queued', extract: undefined }),
			{ ...file('web-1', 'website', 'example.com', ''), file: undefined, url: 'https://example.com', status: 'reading' as const, extract: undefined }
		];
		const findings = await run(contextOf(adopted(), sources));
		expect(ids(findings)).toEqual(['imagery-pictures', 'source-unread:pdf-1', 'source-unread:web-1']);
		expect(findings.find((finding) => finding.id === 'source-unread:pdf-1')!.title).toBe('guide.pdf is waiting to be read');
		expect(findings.find((finding) => finding.id === 'source-unread:web-1')!.evidence).toEqual(['https://example.com']);
	});
});

describe('videos', () => {
	it('finds a video without a poster, and not one with', async () => {
		const video = file('vid-1', 'video', 'spot.mp4', 'video/mp4', {}, {
			videos: [
				{ file: 'spot.mp4', seconds: 12.4 },
				{ file: 'teaser.webm', poster: 'teaser.jpg' }
			]
		});
		const findings = await run(contextOf(adopted(), [video]));
		const poster = findings.filter((finding) => finding.rule === 'video-poster');
		expect(poster.map((finding) => finding.id)).toEqual(['video-poster:vid-1:spot.mp4']);
		expect(poster[0].detail).toContain('12 s');
		expect(poster[0].alternatives?.[0].action).toEqual({ tool: 'read_source_again', input: { id: 'vid-1' } });
		// The poster of the second video is a picture of the imagery.
		expect(ids(findings)).not.toContain('imagery-pictures');
	});

	it('finds a video file that could not be opened', async () => {
		const video = file('vid-2', 'video', 'clip.mov', 'video/quicktime', {}, { notes: ['H.264 cannot be decoded here.'] });
		const findings = await run(contextOf(adopted(), [video]));
		const poster = findings.find((finding) => finding.id === 'video-poster:vid-2')!;
		expect(poster.detail).toContain('H.264 cannot be decoded here.');
	});
});

describe('uploads no decision uses', () => {
	it('finds an upload that nothing was taken from, as a remark', async () => {
		const font = file('font-1', 'font', 'Brand-Regular.woff2', 'font/woff2');
		const findings = await run(contextOf(adopted(), [font]));
		const unused = findings.find((finding) => finding.id === 'upload-unused:font-1')!;
		expect(unused.severity).toBe('nice');
		// Fonts are decided, so taking the file in means reading the fonts again.
		expect(unused.alternatives?.[0].action).toEqual({ tool: 'adopt_brand', input: { redo: ['fonts'] } });
		expect(unused.fix).toContain('redo ["fonts"]');
		expectCallable(findings);
	});

	it('offers a plain adoption when the area is still open', async () => {
		const draft = adopted();
		delete draft.chosen.logo;
		const logo = file('logo-1', 'logo', 'mark.svg', 'image/svg+xml');
		const unused = (await run(contextOf(draft, [logo]))).find((finding) => finding.id === 'upload-unused:logo-1')!;
		expect(unused.alternatives?.[0].action).toEqual({ tool: 'adopt_brand', input: {} });
	});

	it('does not list an upload a decision or an option on the table was read from', async () => {
		const font = file('font-1', 'font', 'Brand-Regular.woff2', 'font/woff2');
		const pdf = file('pdf-1', 'pdf', 'guide.pdf', 'application/pdf');
		const draft = adopted();
		draft.origins!.fonts = { from: 'captured', sources: ['font-1'], confidence: 0.9 };
		draft.options.voice = [
			{ ...{ label: 'A', title: 'As in the guide', reason: '', value: { traits: [], samples: { headline: '', body: '', button: '' } } }, origin: { from: 'captured', sources: ['pdf-1'], confidence: 0.5 } }
		];
		expect(ids(await run(contextOf(draft, [font, pdf])))).not.toContain('upload-unused:font-1');
		expect(ids(await run(contextOf(draft, [font, pdf])))).not.toContain('upload-unused:pdf-1');
	});

	it('leaves texts, websites and failed uploads to the other rules', async () => {
		const findings = await run(contextOf(adopted(), withFailedLogo()));
		expect(findings.filter((finding) => finding.rule === 'upload-unused')).toEqual([]);
		// The logo upload read and taken into the logo is no unused upload either.
		const read = await run(contextOf(adopted(), bakerySources()));
		expect(read.filter((finding) => finding.rule === 'upload-unused')).toEqual([]);
	});
});
