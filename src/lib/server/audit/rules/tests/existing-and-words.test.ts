// The audit for a brand that exists is not the audit for an idea: its colour, its voice and its
// logo are its own, so the rules that would rebuild them stay quiet or become remarks without a way
// that changes the brand. Also: a person-facing `todo` on every finding, the gate lines said once,
// and renders that never load a file from the server's disk. In this folder because the audit
// loads every .ts file in rules/ as a rule.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft } from '#lib/brand.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Source } from '#lib/intake.ts';
import { STATUS_WORDS, gateStates } from '#lib/gates.ts';
import { derivePalette } from '../../../palette.ts';
import type { AuditContext } from '../../index.ts';
import { RULES } from '../../index.ts';
import { drawableSvg } from '../../../intake/pixels/svg.ts';
import { inspect, readableShare } from '../logo.ts';

/** The parts of a captured brand.json the rules read, empty. */
const EMPTY_CAPTURE = { conflicts: [], logos: [], copy: { headlines: [], body: [] }, typography: { families: [] }, assets: { images: [] } };

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const existing = (anchor: string) => {
	const draft = fresh();
	draft.path = 'existing';
	draft.chosen.colors = derivePalette({ anchor, harmony: 'analogous', neutral: 'neutral', distance: 'between' });
	draft.origins = { colors: { from: 'captured', sources: ['website-1'], confidence: 0.9 } };
	return draft;
};

const context = (draft: Draft, more: Partial<AuditContext> = {}): AuditContext => ({ draft, sources: [], extracts: [], ...more });

const audit = async (given: AuditContext) => (await Promise.all(RULES.map((rule) => rule.check(given)))).flat() as Finding[];

const ids = async (given: AuditContext) => (await audit(given)).map((finding) => finding.id);

const text = (id: string, colors: { hex: string; name?: string; share?: number }[], kind: Source['kind'] = 'text'): AuditContext['extracts'][number] => {
	const extract = { summary: 'x', notes: [], colors: colors.map((c) => ({ share: 0.02, where: kind === 'text' ? 'named in the text' : 'accent on a page', ...c })) };
	return { source: { id, kind, name: id, addedAt: '', status: 'read', extract } as Source, extract };
};

describe('a brand that exists keeps its own colour', () => {
	it('is not told to move away from a competitor', async () => {
		const draft = existing('#2563EB');
		draft.strategy.competitors = [{ name: 'Jira', colors: 'blue #0052CC', note: '' }];
		expect(await ids(context(draft))).not.toContain('colors-competitor');
		const idea = { ...existing('#2563EB'), path: 'fresh' as const, origins: {} };
		idea.strategy.competitors = draft.strategy.competitors;
		idea.chosen.colors!.recipe.distance = 'apart';
		expect(await ids(context(idea))).toContain('colors-competitor');
	});

	it('gets no deeper brand colour for a light pink, only links in the text colour as a remark', async () => {
		const findings = await audit(context(existing('#FFA8CD')));
		expect(findings.map((f) => f.id)).not.toContain('colors-brand-light');
		const links = findings.find((f) => f.id === 'colors-links:light')!;
		expect(links.severity).toBe('nice');
		expect(links.alternatives?.every((a) => !a.action)).toBe(true);
		// The same colour for a brand from an idea still offers a deeper one.
		const idea = await audit(context({ ...existing('#FFA8CD'), path: 'fresh', origins: {} }));
		expect(idea.find((f) => f.id === 'colors-links:light')?.alternatives?.[0].action?.tool).toBe('propose_colors');
	});

	it('is black and white on purpose when its material shows no colour', async () => {
		expect(await ids(context(existing('#111111')))).not.toContain('colors-brand-grey');
		expect(await ids(context({ ...existing('#111111'), path: 'fresh', origins: {} }))).toContain('colors-brand-grey');
	});

	it('answers "which colour leads" and "which of two" with set_colors, never with new palettes, and is answered by the roles', async () => {
		const many = ['#004FE1', '#E85A9A', '#2E8B57', '#F28C28', '#7C3AED', '#14827A'].map((hex) => ({ hex, name: `c${hex}` }));
		const findings = await audit(context(existing('#004FE1'), { extracts: [text('text-1', many)] }));
		const count = findings.find((f) => f.id === 'colors-count')!;
		expect(count.severity).toBe('nice');
		expect(count.alternatives?.[0].title).toMatch(/^#0[01]4FE1 leads, the others are accents$/);
		expect(count.alternatives?.map((a) => a.action?.tool)).toEqual(['set_colors', 'set_colors']);
		expect((count.alternatives?.[0].action?.input as { accents: string[] }).accents).toEqual(expect.arrayContaining(['#E85A9A', '#2E8B57', '#7C3AED']));
		const named = existing('#004FE1');
		named.chosen.colors!.roles = { lead: '#004FE1', accents: [], merged: [] };
		expect(await ids(context(named, { extracts: [text('text-1', many)] }))).not.toContain('colors-count');
		const reds = [text('site-1', [{ hex: '#FF5900', share: 0.001 }, { hex: '#FF6801', share: 0.001 }], 'website')];
		const near = (await audit(context(existing('#004FE1'), { extracts: reds }))).find((f) => f.rule === 'colors-near')!;
		expect(near.severity).toBe('nice');
		expect(near.alternatives?.[0].action).toEqual({ tool: 'set_colors', input: { merge: [{ from: '#FF6801', into: '#FF5900' }] } });
		const merged = existing('#004FE1');
		merged.chosen.colors!.roles = { accents: [], merged: [{ from: '#FF6801', into: '#FF5900' }] };
		expect((await ids(context(merged, { extracts: reds }))).some((id) => id.startsWith('colors-near'))).toBe(false);
	});

	it('says a dark site whose kit opens light, and not a light one', async () => {
		const site = (hex: string) =>
			({
				meta: { url: 'https://linear.app/', pages: [] },
				colors: [{ id: 'c1', role: 'background', value: { hex, share: 0.77 }, evidence: [], source: 'observed' }],
				...EMPTY_CAPTURE
			}) as unknown as Brand;
		expect(await ids(context(existing('#5E6AD2'), { captured: site('#08090A') }))).toContain('colors-dark-site');
		expect(await ids(context(existing('#5E6AD2'), { captured: site('#FCFAF5') }))).not.toContain('colors-dark-site');
		// Ritter Sport: one navy band over half the pages, between white ones, is not a dark site.
		const band = {
			meta: { url: 'https://ritter-sport.com/', pages: [] },
			colors: [
				{ id: 'c1', role: 'background', value: { hex: '#182462', share: 0.54 }, evidence: [], source: 'observed' },
				{ id: 'c2', role: 'surface', value: { hex: '#FFFFFF', share: 0.08 }, evidence: [], source: 'observed' }
			],
			...EMPTY_CAPTURE
		} as unknown as Brand;
		expect(await ids(context(existing('#164194'), { captured: band }))).not.toContain('colors-dark-site');
		const dark = (await audit(context(existing('#5E6AD2'), { captured: site('#08090A') }))).find((f) => f.id === 'colors-dark-site')!;
		expect(dark.alternatives?.[0].action).toEqual({ tool: 'set_colors', input: { own_mode: 'dark' } });
		const answered = existing('#5E6AD2');
		answered.chosen.colors!.ownMode = 'dark';
		expect(await ids(context(answered, { captured: site('#08090A') }))).not.toContain('colors-dark-site');
	});
});

describe('a brand that exists keeps its own words and name', () => {
	it('does not hold its own copy against a trait read from the same copy', async () => {
		const draft = existing('#2563EB');
		draft.chosen.voice!.samples.headline = 'Coffee, properly. Since 2011!';
		expect(await ids(context(draft))).toContain('voice-samples:breaks-exclamation');
		draft.origins = { ...draft.origins, voice: { from: 'captured', sources: ['website-1'], confidence: 0.9 } };
		expect(await ids(context(draft))).not.toContain('voice-samples:breaks-exclamation');
	});

	it('does not take the guideline site’s title for the brand’s name', async () => {
		const page = (url: string, title: string, kind: string) => ({ url, title, kind });
		const captured = {
			meta: {
				url: 'https://telli.com/',
				name: 'telli',
				pages: [page('https://telli.com/', 'Pricing | telli', 'site'), page('https://brand.telli.com/', 'telli Brand Hub', 'guideline'), page('https://brand.telli.com/colors', 'telli Brand Hub', 'guideline'), page('https://brand.telli.com/type', 'telli Brand Hub', 'guideline')]
			},
			colors: [],
			conflicts: [],
			logos: [],
			copy: { headlines: [], body: [] },
			typography: { families: [] },
			assets: { images: [] }
		} as unknown as Brand;
		const draft = existing('#004FE1');
		draft.name = 'telli';
		expect((await ids(context(draft, { captured }))).filter((id) => id.startsWith('brand-name'))).toEqual([]);
	});
});

describe('a picture logo of a brand that exists', () => {
	const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
	const wrapped = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><image href="data:image/png;base64,${png}" width="100" height="100"/></svg>`;

	it('wants the vector without holding the Logo gate, and offers to keep the picture', async () => {
		const findings = await audit(context(existing('#2563EB'), { logoSvg: wrapped }));
		const raster = findings.find((f) => f.id === 'logo-vector:embedded-raster')!;
		expect(raster.severity).toBe('should');
		expect(raster.alternatives?.[0].title).toBe('Use the picture as it is');
		expect((await audit(context(fresh(), { logoSvg: wrapped }))).find((f) => f.id === 'logo-vector:embedded-raster')?.severity).toBe('blocker');
	});

	it('knows a picture the adopter wrapped by its marker, and never offers to adopt it again', async () => {
		const adopted = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 313 403" width="313" height="403" data-ground="light" data-raster="true"><image width="313" height="403" href="data:image/png;base64,${png}"/></svg>`;
		for (const draft of [existing('#111111'), fresh()]) {
			const raster = (await audit(context(draft, { logoSvg: adopted }))).find((f) => f.rule === 'logo-vector')!;
			expect(raster.id).toBe('logo-vector:embedded-raster');
			expect(raster.severity).toBe('should');
			expect(raster.alternatives?.[0]).toMatchObject({ title: 'Use the picture as it is' });
			expect(raster.alternatives?.[0].action).toBeUndefined();
			expect(raster.alternatives?.some((a) => a.action?.tool === 'adopt_brand')).toBe(false);
		}
	});
});

describe('type that our reading split or misregistered', () => {
	const ritter = () => {
		const draft = existing('#164194');
		const face = {
			family: 'FuturaRS20 EL',
			weights: [400],
			fallback: 'sans-serif',
			source: 'files' as const,
			files: [
				{ url: '/sources/web/fonts/light.woff', weight: '400', style: 'normal' },
				{ url: '/sources/web/fonts/bold.woff', weight: '400', style: 'normal' }
			]
		};
		draft.chosen.fonts = { ...draft.chosen.fonts!, id: 'captured', heading: face, body: face };
		const extract = {
			summary: 'site',
			notes: [],
			fonts: [
				{ family: 'FuturaRS20_EL_Light', weights: [300], where: 'body', file: 'fonts/light.woff' },
				{ family: 'FuturaRS20_EL_Bold', weights: [700], where: 'headlines', file: 'fonts/bold.woff' }
			]
		};
		const captured = {
			meta: { url: 'https://ritter-sport.com/', pages: [] },
			colors: [],
			conflicts: [
				{ id: 'q-26', topic: 'type', question: '4 typefaces render on the site (FuturaRS20_EL_Light, FuturaRS20_EL_Bold, FuturaRS20_el_light, FuturaRS20_el_bold). Are all of them part of the brand?', evidence: [], related: [] }
			],
			logos: [],
			copy: { headlines: [], body: [] },
			typography: { families: [] },
			assets: { images: [] }
		} as unknown as Brand;
		return context(draft, { captured, extracts: [{ source: { id: 'web', kind: 'website', name: 'site', addedAt: '', status: 'read', extract } as Source, extract }] });
	};

	it('names the bold file registered as the regular one, and does not ask about four typefaces', async () => {
		const found = await ids(ritter());
		expect(found).toContain('type-weights:futurars20el-misregistered');
		expect(found).not.toContain('type-weights:body-bold');
		expect(found.some((id) => id.startsWith('type-conflicts'))).toBe(false);
	});
});

describe('what the person reads', () => {
	const TOOL = /\b[a-z]+_[a-z_]+\b/;

	it('gives every finding a todo without tool names, and a brand from an idea is never told about its material', async () => {
		const idea = fresh();
		idea.chosen.colors = derivePalette({ anchor: '#F2C80F', harmony: 'analogous', neutral: 'neutral', distance: 'between' });
		idea.strategy.purpose = 'TBD';
		delete idea.chosen.imagery;
		idea.stale = ['voice'];
		const logo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><text x="0" y="60" fill="#ffffff" font-size="40">Halde</text></svg>';
		const findings = [
			...(await audit(context(idea, { logoSvg: logo }))),
			...(await audit(context(existing('#FFA8CD'), { logoSvg: readFileSync('fixtures/fresh/logo-1.svg', 'utf8') })))
		];
		expect(findings.length).toBeGreaterThan(8);
		// The ways out are read by the person too: a rival in red, a near pair, a picture logo.
		const rival = fresh();
		rival.chosen.colors = derivePalette({ anchor: '#D0342C', harmony: 'analogous', neutral: 'neutral', distance: 'apart' });
		const pair = [text('site-1', [{ hex: '#FF5900', share: 0.02 }, { hex: '#FF6801', share: 0.02 }], 'website')];
		const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" data-raster="true"><image width="10" height="10" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAJRU5ErkJggg=="/></svg>`;
		const ways = [
			...(await audit(context(rival, { extracts: pair, logoSvg: readFileSync('fixtures/fresh/logo-1.svg', 'utf8'), logoSubject: 'a drill' }))),
			...(await audit(context(existing('#2563EB'), { extracts: pair, logoSvg: picture })))
		];
		expect(ways.flatMap((finding) => finding.alternatives ?? []).length).toBeGreaterThan(8);
		for (const finding of [...findings, ...ways]) {
			expect(finding.todo, finding.id).toBeTruthy();
			expect(finding.todo, finding.id).not.toMatch(TOOL);
			for (const way of finding.alternatives ?? []) {
				expect(`${way.title} ${way.note}`, `${finding.id} ${way.label}`).not.toMatch(TOOL);
				expect(way.note, `${finding.id} ${way.label}`).not.toMatch(/\bwith (choose|keep)\b/);
			}
		}
		for (const finding of findings.slice(0, findings.length / 2)) expect(`${finding.todo} ${finding.detail}`, finding.id).not.toMatch(/material/i);
	});

	it('says an open step once in its gate, and does not call a gate with nothing to look at done', () => {
		const draft = fresh();
		delete draft.chosen.fonts;
		draft.strategy = {};
		const finding = (id: string, rule: string, area: Finding['area']): Finding => ({ id, rule, area, kind: 'missing', severity: 'blocker', title: 't', detail: '', fix: '' });
		const states = gateStates(draft, [finding('step-open:fonts', 'step-open', 'fonts'), finding('strategy-missing', 'strategy-missing', 'strategy')], []);
		const fonts = states.find((state) => state.gate.id === 'fonts')!;
		expect(fonts.missing).toEqual(['not decided: typography']);
		expect(states.find((state) => state.gate.id === 'strategy')!.missing).toHaveLength(1);
		// Assets only looks at findings: before anything exists it is "Later", never "Done".
		expect(states.find((state) => state.gate.id === 'assets')!.status).toBe('later');
		expect(states.find((state) => state.gate.id === 'colors')!.status).toBe('ready');
		expect(STATUS_WORDS.later).toBe('Later');
	});

	it('marks later steps for a second look for a brand from an idea, not for one that exists', async () => {
		const idea = fresh();
		idea.stale = ['voice'];
		expect(await ids(context(idea))).toContain('step-stale:voice');
		expect(gateStates(idea, [], []).find((state) => state.gate.id === 'voice')!.passed).toBe(false);
		const own = { ...existing('#164194'), stale: ['voice' as const] };
		expect(await ids(context(own))).not.toContain('step-stale:voice');
		expect(gateStates(own, [], []).find((state) => state.gate.id === 'voice')!.missing).toEqual([]);
	});

	it('does not count a picture made for the brand as unused material', async () => {
		const picture: Source = {
			id: 'image-1',
			kind: 'image',
			name: 'generated-1.png',
			addedAt: '',
			status: 'read',
			file: { name: 'generated-1.png', type: 'image/png', size: 1, path: 'generated-1.png' },
			generated: { prompt: 'x', model: 'm', at: '' }
		} as Source;
		expect(await ids(context(fresh(), { sources: [picture] }))).not.toContain('upload-unused:image-1');
		expect(await ids(context(fresh(), { sources: [{ ...picture, generated: undefined }] }))).toContain('upload-unused:image-1');
	});
});

describe('the closing round', () => {
	it('renders a tall logo fitted on its longer side', () => {
		const tall = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 300"><rect width="1" height="300" fill="#000"/></svg>';
		const report = inspect(tall);
		expect(report.pixels!.height).toBeLessThanOrEqual(256);
		expect(report.pixels!.width).toBeLessThanOrEqual(256);
	});

	it('lets a vivid logo read softly on the brand’s own light page, and says so only when it truly fades', async () => {
		const page = (svg: string) => {
			const draft = existing('#FF821F');
			draft.chosen.colors!.light.background = '#FCFAF7';
			return audit(context(draft, { logoSvg: svg }));
		};
		const mark = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${fill}"/></svg>`;
		const vivid = (await page(mark('#FF821F'))).find((f) => f.id === 'logo-contrast:light')!;
		expect(vivid.severity).toBe('nice');
		expect(vivid.kind).toBe('unclear');
		expect(vivid.title).toBe('The logo is soft on the light background');
		const pale = (await page(mark('#FFE3CC'))).find((f) => f.id === 'logo-contrast:light')!;
		expect(pale.severity).toBe('should');
		expect(pale.title).toBe('The logo cannot be read on the light background');
	});

	it('says the site disagrees with itself when no guideline was read', async () => {
		const question = 'Corners come in 4 sizes (16, 24, 32, 48px plus pills). Which radius is the rule for cards and inputs, and which for buttons?';
		const captured = (pages: { url: string; kind: string }[]) =>
			({ meta: { url: 'https://klarna.com/', pages }, colors: [], ...EMPTY_CAPTURE, conflicts: [{ id: 'q-a4', topic: 'shape', question, evidence: [], related: [] }] }) as unknown as Brand;
		const title = async (pages: { url: string; kind: string }[]) =>
			(await audit(context(existing('#FFA8CD'), { captured: captured(pages) }))).find((f) => f.rule === 'capture-conflicts')!.title;
		expect(await title([{ url: 'https://klarna.com/', kind: 'site' }])).toBe('The site disagrees with itself (corners)');
		expect(await title([{ url: 'https://brand.klarna.com/', kind: 'guideline' }])).toBe('The site and its guidelines disagree (corners)');
	});

	it('never offers the ink as the brand colour', async () => {
		const draft = existing('#FFA8CD');
		delete draft.chosen.colors;
		const captured = {
			meta: { url: 'https://klarna.com/', pages: [] },
			...EMPTY_CAPTURE,
			colors: [{ id: 'c-ink', role: 'primary', value: { hex: '#0B051D', share: 0.08 }, evidence: [], source: 'observed' }],
			conflicts: [{ id: 'q-a5', topic: 'colour', question: 'Main buttons are filled #0B051D, while the most-used brand colour is #FFA8CD. Which one signals “act here”?', observed: '#0B051D', evidence: [], related: ['c-ink'] }]
		} as unknown as Brand;
		const conflict = (await audit(context(draft, { captured }))).find((f) => f.rule === 'colors-conflict')!;
		expect(conflict.alternatives?.map((a) => a.title)).not.toContain('Make #0B051D the brand colour');
	});
});

describe('renders', () => {
	it('never draws a file from the server’s disk', () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-logo-disk-'));
		const file = path.join(dir, 'secret.png');
		writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="100"><image href="${file}" width="100" height="100"/><image xlink:href="file://${file}" width="100" height="100"/></svg>`;
		// Without the guard resvg draws the file: the test would prove nothing otherwise.
		const unguarded = new Resvg(svg).render().pixels;
		expect(unguarded.some((value, i) => i % 4 === 3 && value > 0)).toBe(true);
		expect(drawableSvg(svg)).not.toContain(file);
		expect(readableShare(inspect(svg), '#ffffff')).toBeUndefined();
	});
});
