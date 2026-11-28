import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft, FontFace, FontSystem } from '#lib/brand.ts';
import type { Brand } from '#lib/brand-json.ts';
import { FONT_SYSTEMS } from '#lib/presets.ts';
import type { AuditContext } from './index.ts';
import { closestPresets, rules } from './rules/type.ts';

/** Contexts are built by hand from the fixtures: Halde (a finished fresh brand) and the captured bakery. */

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const captureDir = `fixtures/existing/captures/${readdirSync('fixtures/existing/captures')[0]}`;
const capturedBrand = () => JSON.parse(readFileSync(`${captureDir}/brand.json`, 'utf8')) as Brand;

const context = (draft: Draft, captured?: Brand, extracts: AuditContext['extracts'] = []): AuditContext => ({
	draft,
	sources: extracts.map((entry) => entry.source),
	extracts,
	captured
});

async function run(ctx: AuditContext): Promise<Finding[]> {
	const out: Finding[] = [];
	for (const rule of rules) out.push(...(await rule.check(ctx)));
	return out;
}

/** The bakery's faces as adopt-fonts would decide them: from the captured files. */
function bakeryFonts(brand = capturedBrand()): FontSystem {
	const fromCapture = (family: string, fallback: string): FontFace => {
		const entry = brand.typography.families.find((f) => f.value.family === family)!;
		return {
			family,
			weights: entry.value.weights,
			fallback,
			source: 'files',
			files: entry.value.files.map((file) => ({ url: `/sources/website-fixture1/${file.file}`, weight: file.weight, style: file.style, format: 'woff2' }))
		};
	};
	return {
		id: 'captured',
		character: 'premium',
		heading: fromCapture('Fraunces', 'ui-serif, Georgia, serif'),
		body: fromCapture('DM Sans', 'ui-sans-serif, system-ui, sans-serif'),
		mono: { family: 'JetBrains Mono', weights: [400, 500], fallback: 'ui-monospace, monospace' },
		moods: [],
		note: 'As on the website.'
	};
}

const existing = (fonts: FontSystem): Draft => ({ ...fresh(), path: 'existing', chosen: { ...fresh().chosen, fonts } });

const system = (heading: FontFace, body: FontFace, mono?: FontFace): FontSystem => ({
	id: 'captured',
	character: 'modern',
	heading,
	body,
	mono: mono ?? { family: 'JetBrains Mono', weights: [400, 500], fallback: 'ui-monospace, monospace' },
	moods: [],
	note: ''
});

const sans = 'ui-sans-serif, system-ui, sans-serif';

/** The tool the action names must accept it: three different preset ids with reasons, labelled A, B and C. */
function expectValidProposal(input: Record<string, unknown>) {
	const options = input.options as { label: string; id: string; reason: string }[];
	expect(options.map((option) => option.label)).toEqual(['A', 'B', 'C']);
	expect(new Set(options.map((option) => option.id)).size).toBe(3);
	for (const option of options) {
		expect(FONT_SYSTEMS.some((preset) => preset.id === option.id)).toBe(true);
		expect(option.reason.trim().length).toBeGreaterThan(20);
	}
	expect(Object.keys(input)).toEqual(['options']);
}

describe('type rules', () => {
	it('finds nothing in the finished Halde brand', async () => {
		expect(await run(context(fresh()))).toEqual([]);
	});

	it('finds nothing in any preset left as it is', async () => {
		for (const preset of FONT_SYSTEMS) {
			const draft = fresh();
			draft.chosen.fonts = preset;
			expect(await run(context(draft)), preset.id).toEqual([]);
		}
	});

	it('gives the bakery no blocker for its own faces, only the remark on its scale', async () => {
		const findings = await run(context(existing(bakeryFonts()), capturedBrand()));
		expect(findings.filter((f) => f.severity === 'blocker')).toEqual([]);
		expect(findings.map((f) => f.id)).toEqual(['type-scale']);
		const scale = findings[0];
		expect(scale.severity).toBe('nice');
		expect(scale.detail).toContain('16 and 17 px');
		expect(scale.evidence?.[0]).toContain('127.0.0.1:36465/index.html');
	});

	it('blocks a licensed face without files and offers the closest presets', async () => {
		const fonts = bakeryFonts();
		fonts.heading = { family: 'Canela', weights: [400, 700], fallback: 'ui-serif, Georgia, serif', source: 'system' };
		const [found] = await run(context(existing(fonts)));
		expect(found.id).toBe('type-loading:canela');
		expect(found.severity).toBe('blocker');
		expect(found.kind).toBe('wrong');
		expect(found.detail).toContain('heading');
		const action = found.alternatives?.[0].action;
		expect(action?.tool).toBe('propose_fonts');
		expectValidProposal(action!.input);
		// DM Sans stays where a preset has it, and Canela is a serif: the newspaper preset keeps both kinds.
		const ids = (action!.input.options as { id: string }[]).map((option) => option.id);
		expect(ids[0]).toBe('newspaper');
		expect(found.alternatives?.[1].action).toBeUndefined();
	});

	it('names a face used for heading and body once', async () => {
		const brandon: FontFace = { family: 'Brandon Grotesque', weights: [400, 700], fallback: sans, source: 'system' };
		const draft = existing(system(brandon, brandon));
		const loading = (await run(context(draft))).filter((f) => f.rule === 'type-loading');
		expect(loading.map((f) => f.id)).toEqual(['type-loading:brandongrotesque']);
		expect(loading[0].detail).toContain('heading and body');
		const ids = (loading[0].alternatives?.[0].action?.input.options as { id: string }[]).map((option) => option.id);
		// Brandon Grotesque is a geometric sans: the presets with geometric faces come first.
		expect(['product', 'launch', 'newspaper', 'health', 'studio']).toContain(ids[0]);
	});

	it('catches a commercial face marked as a Google font, and a file face without files', async () => {
		const gotham: FontFace = { family: 'Gotham', weights: [400, 700], fallback: sans };
		const empty: FontFace = { family: 'Lumen Grotesk', weights: [400, 700], fallback: sans, source: 'files', files: [] };
		const ids = (await run(context(existing(system(gotham, empty))))).map((f) => f.id);
		expect(ids).toContain('type-loading:gotham');
		expect(ids).toContain('type-loading:lumengrotesk');
	});

	it('leaves a face that every reader has installed alone', async () => {
		const georgia: FontFace = { family: 'Georgia', weights: [400, 700], fallback: 'serif', source: 'system' };
		const arial: FontFace = { family: 'Arial', weights: [400, 700], fallback: sans, source: 'system' };
		const findings = await run(context(existing(system(georgia, arial))));
		expect(findings.filter((f) => f.rule === 'type-loading')).toEqual([]);
	});

	it('gives a monospace that cannot load less weight than a text face', async () => {
		const fonts = bakeryFonts();
		fonts.mono = { family: 'Berkeley Mono', weights: [400], fallback: 'ui-monospace, monospace', source: 'system' };
		const [found] = (await run(context(existing(fonts)))).filter((f) => f.rule === 'type-loading');
		expect(found.severity).toBe('should');
	});

	it('offers an option already on the table that loads, through choose', async () => {
		const fonts = bakeryFonts();
		fonts.heading = { family: 'Canela', weights: [400], fallback: 'ui-serif, serif', source: 'system' };
		const draft = existing(fonts);
		draft.options.fonts = [
			{ label: 'A', title: 'As on the site', reason: 'Measured.', value: fonts },
			{ label: 'B', title: 'Newspaper', reason: 'Closest serif.', value: FONT_SYSTEMS.find((p) => p.id === 'newspaper')! },
			{ label: 'C', title: 'Fraunces', reason: 'Warm serif.', value: FONT_SYSTEMS.find((p) => p.id === 'fraunces')! }
		];
		const [found] = await run(context(draft));
		expect(found.alternatives?.map((a) => a.action?.tool)).toEqual(['choose', 'choose', 'propose_fonts']);
		expect(found.alternatives?.[0].action?.input).toEqual({ step: 'fonts', label: 'B' });
		expect(found.alternatives?.map((a) => a.label)).toEqual(['A', 'B', 'C']);
	});

	it('leaves the action out where propose_fonts would refuse: a fresh brand whose values are open', async () => {
		const draft = fresh();
		draft.chosen.fonts = system({ family: 'Canela', weights: [400], fallback: 'serif', source: 'system' }, FONT_SYSTEMS[0].body);
		delete draft.chosen.values;
		const [found] = await run(context(draft));
		expect(found.id).toBe('type-loading:canela');
		expect(found.alternatives?.every((a) => a.action === undefined)).toBe(true);
	});

	it('notes the licence of a commercial face that loads from files', async () => {
		const graphik: FontFace = {
			family: 'Graphik',
			weights: [400, 700],
			fallback: sans,
			source: 'files',
			files: [
				{ url: '/sources/font-1/graphik-regular.woff2', weight: '400', style: 'normal' },
				{ url: '/sources/font-1/graphik-bold.woff2', weight: '700', style: 'normal' }
			]
		};
		const findings = await run(context(existing(system(FONT_SYSTEMS[6].heading, graphik))));
		expect(findings.map((f) => [f.id, f.severity])).toEqual([['type-licence:graphik', 'nice']]);
	});

	it('finds a body face without bold, and the heading face used for body', async () => {
		const light: FontFace = { family: 'Lumen Text', weights: [300, 400], fallback: sans, source: 'files', files: [{ url: '/x.woff2', weight: '300 400', style: 'normal' }] };
		let findings = await run(context(existing(system(FONT_SYSTEMS[6].heading, light))));
		const bold = findings.find((f) => f.id === 'type-weights:body-bold');
		expect(bold?.title).toBe('The body face Lumen Text has no bold');
		expect(bold?.alternatives?.[0].action?.tool).toBe('propose_fonts');
		expect(bold?.alternatives?.[1].title).toBe('Bring the bold file');

		const anton = FONT_SYSTEMS.find((p) => p.id === 'headline')!.heading;
		findings = await run(context(existing(system(anton, anton))));
		expect(findings.find((f) => f.id === 'type-weights:body-bold')?.title).toContain('with one weight, also sets the body text');
	});

	it('takes a variable file as every weight it covers', async () => {
		const variable: FontFace = { family: 'Lumen Sans', weights: [400, 700], fallback: sans, source: 'files', files: [{ url: '/v.woff2', weight: '100 900', style: 'normal' }] };
		expect((await run(context(existing(system(FONT_SYSTEMS[6].heading, variable))))).map((f) => f.id)).toEqual([]);
	});

	it('finds weights a file face claims but has no file for', async () => {
		const partial: FontFace = { family: 'Lumen Sans', weights: [400, 600, 700], fallback: sans, source: 'files', files: [{ url: '/r.woff2', weight: '400', style: 'normal' }, { url: '/b.woff2', weight: '700', style: 'normal' }, { url: '/i.woff2', weight: '600', style: 'italic' }] };
		const found = (await run(context(existing(system(FONT_SYSTEMS[6].heading, partial))))).find((f) => f.id === 'type-weights:body-files');
		expect(found?.title).toBe('Lumen Sans has no file for weight 600');
	});

	it('finds a missing monospace and one that is not monospaced', async () => {
		const fonts = bakeryFonts();
		fonts.mono = { family: '', weights: [], fallback: '' };
		let [found] = await run(context(existing(fonts)));
		expect([found.id, found.kind, found.severity]).toEqual(['type-mono', 'missing', 'should']);
		expectValidProposal(found.alternatives![0].action!.input);
		// The kept faces win: the fraunces preset keeps Fraunces for the heading.
		expect((found.alternatives![0].action!.input.options as { id: string }[])[0].id).toBe('fraunces');

		fonts.mono = { family: 'Lumen Grotesk', weights: [400], fallback: sans };
		[found] = await run(context(existing(fonts)));
		expect([found.id, found.kind]).toEqual(['type-mono', 'unclear']);
	});

	it('finds a pairing that is too alike, two serifs, and a display face for body', async () => {
		const helvetica: FontFace = { family: 'Helvetica Neue', weights: [400, 700], fallback: sans, source: 'system' };
		const arial: FontFace = { family: 'Arial', weights: [400, 700], fallback: sans, source: 'system' };
		expect((await run(context(existing(system(helvetica, arial))))).map((f) => f.id)).toEqual(['type-pairing:alike']);

		const serifs = system(FONT_SYSTEMS.find((p) => p.id === 'fraunces')!.heading, FONT_SYSTEMS.find((p) => p.id === 'gazette')!.heading);
		const twoSerifs = (await run(context(existing(serifs)))).find((f) => f.id === 'type-pairing:alike');
		expect(twoSerifs?.title).toBe('Two different serifs: Fraunces and Cormorant Garamond');

		const display = system(FONT_SYSTEMS[0].heading, { family: 'Pacifico Script', weights: [400, 700], fallback: 'cursive' });
		expect((await run(context(existing(display)))).map((f) => f.id)).toContain('type-pairing:body-display');
	});

	it('counts the typefaces of the material, without icon fonts and stray ones', async () => {
		const brand = capturedBrand();
		const extra = (family: string, share: number) => ({ ...brand.typography.families[0], id: family, value: { ...brand.typography.families[0].value, family, share } });
		brand.typography.families.push(extra('Font Awesome 6 Free', 0.05), extra('Times New Roman', 0.01), extra('Caveat', 0.04));
		// Two typefaces of the site plus one: three, fine.
		expect((await run(context(existing(bakeryFonts()), brand))).map((f) => f.id)).not.toContain('type-families');

		const pdf = {
			source: { id: 'pdf-1', kind: 'pdf' as const, name: 'brand-guide.pdf', addedAt: '', status: 'read' as const },
			extract: { summary: '', notes: [], fonts: [{ family: 'ABCDEF+Gotham-Bold', weights: [700], where: 'page 2' }] }
		};
		const findings = await run(context(existing(bakeryFonts()), brand, [pdf]));
		const found = findings.find((f) => f.id === 'type-families')!;
		expect(found.title).toBe('The material uses 4 typefaces; a font system holds three');
		expect(found.detail).toContain('Gotham');
		expect(found.detail).not.toContain('Awesome');
		// The faces that set the text are in the chosen system, so it is a remark.
		expect(found.severity).toBe('nice');
		expect(found.evidence).toContain('brand-guide.pdf, page 2');

		const undecided = existing(bakeryFonts());
		delete undecided.chosen.fonts;
		expect((await run(context(undecided, brand, [pdf]))).find((f) => f.id === 'type-families')?.severity).toBe('should');
	});

	it('turns the capture\'s type conflicts into findings', async () => {
		const brand = capturedBrand();
		brand.conflicts.push(
			{ id: 'conflict-1', question: 'Which heading face is right?', topic: 'type', declared: 'Fraunces for headlines', observed: 'Georgia on the shop pages', related: [], evidence: [{ page: 'http://127.0.0.1:36465/brand.html', where: 'Type section' }] },
			{ id: 'conflict-2', question: 'Which red?', topic: 'colour', related: [], evidence: [] }
		);
		const findings = (await run(context(existing(bakeryFonts()), brand))).filter((f) => f.rule === 'type-conflicts');
		expect(findings.map((f) => [f.id, f.severity])).toEqual([['type-conflicts:conflict-1', 'nice']]);
		expect(findings[0].evidence).toEqual(['127.0.0.1:36465/brand.html, Type section']);

		const other = bakeryFonts();
		other.heading = FONT_SYSTEMS[0].heading;
		expect((await run(context(existing(other), brand))).find((f) => f.rule === 'type-conflicts')?.severity).toBe('should');
	});

	it('leaves a regular scale alone', async () => {
		const brand = capturedBrand();
		brand.typography.scale!.value = { sizes: [12, 16, 21, 28, 37, 50], base: 16, ratio: 1.333, ratioName: 'Perfect fourth' };
		expect((await run(context(existing(bakeryFonts()), brand))).map((f) => f.id)).toEqual([]);
	});

	it('gives stable ids and a fix that names a tool for every finding', async () => {
		const fonts = system({ family: 'Canela', weights: [400], fallback: 'serif', source: 'system' }, { family: 'Lumen Text', weights: [400], fallback: sans, source: 'system' }, { family: '', weights: [], fallback: '' });
		const one = await run(context(existing(fonts), capturedBrand()));
		const two = await run(context(existing(fonts), capturedBrand()));
		expect(one.map((f) => f.id)).toEqual(two.map((f) => f.id));
		expect(new Set(one.map((f) => f.id)).size).toBe(one.length);
		for (const f of one) {
			expect(f.area).toBe('fonts');
			expect(f.fix).toMatch(/propose_fonts|add_source|accept_finding|adopt_brand/);
		}
	});

	it('ranks presets that keep the faces that stay', () => {
		const fonts = bakeryFonts();
		const [first] = closestPresets(fonts, ['body']);
		expect(first.preset.id).toBe('fraunces');
		expect(first.reason).toContain('Keeps Fraunces for the heading');
	});
});
