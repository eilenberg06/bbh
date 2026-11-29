// Unit tests of the colour rules, on audit contexts built by hand from the Halde fixture (a finished
// fresh brand) and the Lumen & Rye capture (an existing one).
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding, FixAction } from '#lib/audit.ts';
import type { ColorRecipe, Draft, Palette } from '#lib/brand.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Extract, Source } from '#lib/intake.ts';
import { derivePalette } from '../../palette.ts';
import type { AuditContext } from '../index.ts';
import { rules } from './colors.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const captures = 'fixtures/existing/captures';
const captured = () =>
	JSON.parse(readFileSync(`${captures}/${readdirSync(captures)[0]}/brand.json`, 'utf8')) as Brand;

const source = (id: string, kind: Source['kind'], extract: Extract): { source: Source; extract: Extract } => {
	const entry: Source = { id, kind, name: `${id}.${kind}`, addedAt: '2026-11-01T00:00:00.000Z', status: 'read', extract };
	return { source: entry, extract };
};

function context(draft: Draft, more: Partial<AuditContext> = {}): AuditContext {
	const extracts = more.extracts ?? [];
	return { draft, sources: extracts.map((entry) => entry.source), extracts, ...more };
}

async function run(given: AuditContext): Promise<Finding[]> {
	const findings: Finding[] = [];
	for (const rule of rules) findings.push(...(await rule.check(given)));
	return findings;
}

/** A fresh brand with another palette chosen. */
function withPalette(recipe: Partial<ColorRecipe>, change?: (palette: Palette) => void): Draft {
	const draft = fresh();
	const palette = derivePalette({ ...draft.chosen.colors!.recipe, ...recipe });
	change?.(palette);
	draft.chosen.colors = palette;
	return draft;
}

/** An existing brand at the point where its colours are decided: Lumen & Rye's rust red, warm greys. */
function lumen(recipe: Partial<ColorRecipe> = {}): Draft {
	const draft = withPalette({ anchor: '#B4472B', harmony: 'analogous', neutral: 'warm', distance: 'between', ...recipe });
	draft.path = 'existing';
	draft.name = 'Lumen & Rye';
	draft.strategy.competitors = [
		{ name: 'Zeit fuer Brot', colors: 'brown and white', note: '' },
		{ name: 'Sironi', colors: 'black and white', note: '' },
		{ name: 'Brot ist Gold', colors: 'gold and black', note: '' }
	];
	draft.origins = { colors: { from: 'captured', sources: ['website-fixture1'], confidence: 0.9 } };
	return draft;
}

const leaflet = () =>
	source('text-1', 'text', {
		summary: 'The about text.',
		text: 'Our rust red is #B4472B.',
		colors: [{ hex: '#b4472b', share: 0, where: 'named in the text' }],
		notes: []
	});

type Proposed = { label: string; title: string; reason: string } & ColorRecipe;

/** Checks an action the way `propose_colors` will: three options A to C, one per distance, each computable. */
function expectProposal(action: FixAction | undefined) {
	expect(action?.tool).toBe('propose_colors');
	const options = (action!.input.options as Proposed[]).slice();
	expect(Object.keys(action!.input)).toEqual(['options']);
	expect(options.map((option) => option.label)).toEqual(['A', 'B', 'C']);
	expect(options.map((option) => option.distance).sort()).toEqual(['apart', 'between', 'close']);
	for (const option of options) {
		expect(option.title.trim()).not.toBe('');
		expect(option.reason.trim()).not.toBe('');
		expect(option.anchor).toMatch(/^#[0-9A-F]{6}$/);
		expect(['monochrome', 'analogous', 'complementary', 'triadic']).toContain(option.harmony);
		expect(['warm', 'neutral', 'cool']).toContain(option.neutral);
		expect(Object.keys(option).sort()).toEqual(['anchor', 'distance', 'harmony', 'label', 'neutral', 'reason', 'title']);
		expect(() => derivePalette(option)).not.toThrow();
	}
	return options;
}

// `audit/index.ts` loads every file of this folder, tests included, into the running server, where
// `describe` throws. Until its glob leaves tests out, the suite only declares itself under vitest.
const suite = process.env.VITEST ? describe : () => {};

suite('colour rules', () => {
	it('finds nothing in the finished Halde brand', async () => {
		expect(await run(context(fresh()))).toEqual([]);
	});

	it('finds nothing before colours are decided and without material', async () => {
		const draft = fresh();
		delete draft.chosen.colors;
		expect(await run(context(draft))).toEqual([]);
	});

	it('blocks on text that cannot be read, per mode, with a repaired palette as the way out', async () => {
		const draft = withPalette({}, (palette) => {
			palette.light['muted-foreground'] = 'oklch(0.75 0.01 68)';
			palette.dark['primary-foreground'] = 'oklch(0.7 0.05 166)';
		});
		const findings = await run(context(draft));
		const light = findings.find((finding) => finding.id === 'colors-contrast:light')!;
		const dark = findings.find((finding) => finding.id === 'colors-contrast:dark')!;
		expect(light.severity).toBe('blocker');
		expect(light.kind).toBe('wrong');
		expect(light.rule).toBe('colors-contrast');
		expect(light.title).toBe('Text cannot be read in light mode: 2 pairs below 4.5 to 1');
		expect(light.detail).toContain('the muted text on muted surfaces');
		expect(light.detail).toContain('the muted text on the page');
		expect(dark.detail).toContain('the text on buttons on the brand colour');
		const [repair] = light.alternatives!;
		expect(repair.swatches?.length).toBeGreaterThan(2);
		const options = expectProposal(repair.action);
		// Option A is the repair: the same brand colour and recipe.
		expect(options[0].anchor).toBe('#1F6F54');
		expect(options[0].harmony).toBe('analogous');
		expect(options[0].distance).toBe('apart');
	});

	it('picks a repair that is already on the table with choose', async () => {
		const draft = withPalette({}, (palette) => {
			palette.light.foreground = 'oklch(0.8 0 0)';
		});
		draft.options.colors = [
			{ label: 'B', title: 'Moss', reason: 'x', value: derivePalette({ anchor: '#1F6F54', harmony: 'analogous', neutral: 'warm', distance: 'apart' }) }
		];
		const light = (await run(context(draft))).find((finding) => finding.id === 'colors-contrast:light')!;
		expect(light.alternatives![0].action).toEqual({ tool: 'choose', input: { step: 'colors', label: 'B' } });
	});

	it('leaves out an action the tool would refuse (a fresh brand with fonts open)', async () => {
		const draft = withPalette({}, (palette) => {
			palette.light.foreground = 'oklch(0.8 0 0)';
		});
		delete draft.chosen.fonts;
		const light = (await run(context(draft))).find((finding) => finding.id === 'colors-contrast:light')!;
		expect(light.alternatives![0].action).toBeUndefined();
		// On an existing brand the order is not enforced, so the action is there.
		draft.path = 'existing';
		const again = (await run(context(draft))).find((finding) => finding.id === 'colors-contrast:light')!;
		expect(again.alternatives![0].action?.tool).toBe('propose_colors');
	});

	it('warns about links and error text in a colour too light for the page', async () => {
		const draft = withPalette({}, (palette) => {
			palette.light.primary = 'oklch(0.8 0.12 166)';
			palette.light['primary-foreground'] = 'oklch(0.16 0.03 166)';
			palette.light.destructive = 'oklch(0.72 0.17 27)';
		});
		const findings = await run(context(draft));
		const links = findings.find((finding) => finding.id === 'colors-links:light')!;
		expect(links.severity).toBe('should');
		expect(links.alternatives?.[0].title).toBe('Deeper brand colour');
		expect(findings.find((finding) => finding.id === 'colors-error-text:light')?.severity).toBe('should');
		expect(findings.some((finding) => finding.severity === 'blocker')).toBe(false);
	});

	it('remarks on a yellow brand colour that carries dark text, and offers a deeper one with white text', async () => {
		const findings = await run(context(withPalette({ anchor: '#F2C80F' })));
		const light = findings.find((finding) => finding.id === 'colors-brand-light')!;
		expect(light.severity).toBe('nice');
		const [deeper] = light.alternatives!;
		expect(deeper.swatches?.[0]).toMatch(/^#/);
		const options = expectProposal(deeper.action);
		const result = derivePalette(options[0]);
		expect(result.checks.every((check) => check.pass)).toBe(true);
		// White text on it now.
		expect(result.light['primary-foreground']).toMatch(/^oklch\(0\.98/);
		expect(findings.some((finding) => finding.severity === 'blocker')).toBe(false);
	});

	it('asks whether a grey brand colour is meant, offering a colour from the material', async () => {
		const findings = await run(context(withPalette({ anchor: '#6B6B6B' }), { extracts: [leaflet()] }));
		const grey = findings.find((finding) => finding.id === 'colors-brand-grey')!;
		expect(grey.title).toBe('The brand colour is a grey');
		expect(grey.kind).toBe('unclear');
		expect(grey.alternatives!.map((alternative) => alternative.label)).toEqual(['A', 'B']);
		expect(grey.alternatives![0].action).toBeUndefined();
		expect(grey.alternatives![1].title).toContain('#B4472B');
		expect(expectProposal(grey.alternatives![1].action)[0].anchor).toBe('#B4472B');
	});

	it('finds a brand colour that can hardly be told from the greys', async () => {
		const grey = (await run(context(withPalette({ anchor: '#77705C', neutral: 'warm' })))).find(
			(finding) => finding.id === 'colors-brand-grey'
		)!;
		expect(grey.title).toBe('The brand colour is hard to tell from the greys');
		expect(grey.alternatives?.[1]?.title).toBe('Stronger brand colour');
	});

	it('finds an error red that looks like the brand colour', async () => {
		const draft = withPalette({}, (palette) => {
			palette.light.destructive = palette.light.primary;
		});
		const findings = await run(context(draft));
		expect(findings.find((finding) => finding.id === 'colors-error-brand')?.detail).toContain('light mode');
	});

	it('finds buttons that do not stand out from the page', async () => {
		const draft = withPalette({}, (palette) => {
			palette.dark.primary = 'oklch(0.2 0.02 166)';
			palette.dark['primary-foreground'] = 'oklch(0.985 0 0)';
		});
		const findings = await run(context(draft));
		expect(findings.find((finding) => finding.id === 'colors-brand-faint:dark')?.severity).toBe('should');
	});

	it('asks which of two reds a hair apart is meant', async () => {
		const draft = lumen();
		const pdf = source('pdf-1', 'pdf', {
			summary: 'Guideline',
			colors: [{ hex: '#B94A2E', share: 0.02, where: 'page 2, swatch', name: 'Crust rust' }],
			notes: []
		});
		const findings = await run(context(draft, { captured: captured(), extracts: [leaflet(), pdf] }));
		const pair = findings.find((finding) => finding.rule === 'colors-near')!;
		// The stated, used one first.
		expect(pair.id).toBe('colors-near:b4472b-b94a2e');
		expect(pair.title).toBe('Two reds a hair apart: #B4472B and #B94A2E');
		expect(pair.severity).toBe('should');
		const [a, b] = pair.alternatives!;
		// The palette is built on the first one already: picking it records the other as its drift.
		expect(a.action).toEqual({ tool: 'set_colors', input: { merge: [{ from: '#B94A2E', into: '#B4472B' }] } });
		expect(b.title).toBe('It is Crust rust #B94A2E');
		// An existing brand's palette stays as read: the answer is recorded with set_colors, no palettes are computed.
		expect(b.action).toEqual({ tool: 'set_colors', input: { merge: [{ from: '#B4472B', into: '#B94A2E' }] } });
		expect(b.note).toContain('#B4472B is drift');
		// Before its colours are decided, the way out does put palettes on the table.
		const open = lumen();
		delete open.chosen.colors;
		const asked = (await run(context(open, { captured: captured(), extracts: [leaflet(), pdf] }))).find((finding) => finding.rule === 'colors-near')!;
		expect(expectProposal(asked.alternatives![1].action)[0].anchor).toBe('#B94A2E');
		expect(pair.evidence?.some((line) => line.includes('page 2'))).toBe(true);
	});

	it('leaves the same colour written twice alone, and ignores photo colours', async () => {
		const photo = source('image-1', 'image', {
			summary: 'A photo',
			colors: [
				{ hex: '#2E6FD0', share: 0.4, where: 'pixels' },
				{ hex: '#3070D2', share: 0.3, where: 'pixels' }
			],
			notes: []
		});
		const findings = await run(context(lumen(), { captured: captured(), extracts: [leaflet(), photo] }));
		expect(findings.filter((finding) => finding.rule === 'colors-near')).toEqual([]);
	});

	it('counts more brand colours than a system holds', async () => {
		const pdf = source('pdf-1', 'pdf', {
			summary: 'Guideline',
			colors: [
				{ hex: '#2563EB', share: 0.1, where: 'page 3', name: 'Sky' },
				{ hex: '#C2187A', share: 0.1, where: 'page 3', name: 'Berry' }
			],
			notes: []
		});
		const findings = await run(context(lumen(), { captured: captured(), extracts: [leaflet(), pdf] }));
		const many = findings.find((finding) => finding.id === 'colors-count')!;
		// The bakery's palette is decided and its own: the question is only what the others are for.
		expect(many.title).toBe('The material shows 4 more colours besides the brand colour');
		expect(many.severity).toBe('nice');
		expect(many.alternatives?.map((alternative) => alternative.action?.tool)).toEqual(['set_colors', 'set_colors']);
		// Undecided, it asks which leads and puts palettes on the table for each.
		const open = lumen();
		delete open.chosen.colors;
		const ask = (await run(context(open, { captured: captured(), extracts: [leaflet(), pdf] }))).find((finding) => finding.id === 'colors-count')!;
		expect(ask.title).toBe('The material uses 5 brand colours; a design system holds about 4');
		for (const alternative of ask.alternatives!) expectProposal(alternative.action);
		// The real bakery has three: rust, moss, honey.
		expect((await run(context(lumen(), { captured: captured(), extracts: [leaflet()] }))).some((f) => f.id === 'colors-count')).toBe(false);
	});

	it('turns the capture’s colour conflicts into findings with both answers', async () => {
		const brand = captured();
		brand.conflicts = [
			{
				id: 'q-1',
				topic: 'colour',
				question: 'The site uses #B4472B where the guidelines specify Crust rust #A8402A. Same colour drifting, or a different one?',
				declared: '#A8402A',
				observed: '#B4472B',
				related: ['color-4'],
				evidence: [{ page: 'http://lumenandrye.example/brand.html', where: 'guidelines · “Crust rust”' }]
			},
			{
				id: 'q-2',
				topic: 'colour',
				question: 'The guidelines declare Night, but it never appears on the pages we read.',
				declared: '#101830',
				related: [],
				evidence: []
			},
			{ id: 'q-3', topic: 'type', question: 'Fonts?', related: [], evidence: [] }
		];
		const draft = lumen();
		delete draft.chosen.colors;
		const findings = (await run(context(draft, { captured: brand }))).filter((finding) => finding.rule === 'colors-conflict');
		expect(findings.map((finding) => finding.id)).toEqual(['colors-conflict:q-1', 'colors-conflict:q-2']);
		const [drift, unused] = findings;
		expect(drift.severity).toBe('should');
		expect(drift.evidence).toEqual(['lumenandrye.example/brand.html: guidelines · “Crust rust”']);
		expect(drift.alternatives!.map((alternative) => alternative.swatches?.[0])).toEqual(['#A8402A', '#B4472B']);
		expect(expectProposal(drift.alternatives![0].action)[0].anchor).toBe('#A8402A');
		expect(unused.severity).toBe('nice');

		// Once the palette is built on one of the two, the question is a remark.
		const settled = (await run(context(lumen(), { captured: brand }))).find((finding) => finding.id === 'colors-conflict:q-1')!;
		expect(settled.severity).toBe('nice');
		expect(settled.alternatives![1].action).toBeUndefined();
	});

	it('lists colours the material names that the palette leaves out', async () => {
		const pdf = source('pdf-1', 'pdf', {
			summary: 'Guideline',
			colors: [
				{ hex: '#B4472B', share: 0.05, where: 'page 2', name: 'Crust rust' },
				{ hex: '#5E6B3A', share: 0.01, where: 'page 2', name: 'Field moss' },
				{ hex: '#F6EFE4', share: 0.5, where: 'page 2', name: 'Flour cream' }
			],
			notes: []
		});
		const findings = await run(context(lumen(), { extracts: [leaflet(), pdf] }));
		const missing = findings.find((finding) => finding.id === 'colors-named')!;
		expect(missing.severity).toBe('should');
		expect(missing.detail).toContain('Field moss #5E6B3A');
		// The warm greys come close enough to the cream.
		expect(missing.detail).not.toContain('Flour cream');
		expect(missing.detail).not.toContain('Crust rust');
		expect(missing.alternatives![0].action).toBeUndefined();
		expect(missing.alternatives![1].title).toBe('Build on Field moss #5E6B3A');
		// The bakery's palette is its own: building on moss is advice, not three new palettes.
		expect(missing.alternatives![1].action).toBeUndefined();
	});

	it('finds a palette that sits on a competitor’s colour, unless it was meant to', async () => {
		const findings = await run(context(withPalette({ anchor: '#D0342C', distance: 'apart' })));
		const rival = findings.find((finding) => finding.id === 'colors-competitor')!;
		expect(rival.severity).toBe('should');
		expect(rival.kind).toBe('wrong');
		expect(rival.title).toBe("The brand colour sits on Hilti Fleet Management and Bauhaus rental's colours");
		const [keep, between, apart] = rival.alternatives!;
		expect(keep.action).toBeUndefined();
		const options = expectProposal(between.action);
		expect(apart.action).toEqual(between.action);
		expect(options[0].anchor).toBe('#D0342C');
		expect(options[0].distance).toBe('close');
		expect(between.title).toBe(options[1].title);

		const meant = (await run(context(withPalette({ anchor: '#D0342C', distance: 'close' })))).find(
			(finding) => finding.id === 'colors-competitor'
		)!;
		expect(meant.severity).toBe('nice');
	});

	it('finds no blocker for Lumen & Rye as the bakery has it', async () => {
		const findings = await run(context(lumen(), { captured: captured(), extracts: [leaflet()] }));
		expect(findings.filter((finding) => finding.severity === 'blocker')).toEqual([]);
		// Its rust red is not Zeit fuer Brot's brown.
		expect(findings.some((finding) => finding.id === 'colors-competitor')).toBe(false);
	});

	it('gives every finding a fix that names a tool and stable, unique ids', async () => {
		const drafts = [withPalette({ anchor: '#F2C80F' }), withPalette({ anchor: '#6B6B6B' }), withPalette({ anchor: '#D0342C' })];
		for (const draft of drafts) {
			const findings = await run(context(draft, { captured: captured(), extracts: [leaflet()] }));
			const again = await run(context(draft, { captured: captured(), extracts: [leaflet()] }));
			expect(again).toEqual(findings);
			expect(new Set(findings.map((finding) => finding.id)).size).toBe(findings.length);
			for (const finding of findings) {
				expect(finding.area).toBe('colors');
				expect(finding.fix).toMatch(/propose_colors|choose|accept_finding/);
				for (const alternative of finding.alternatives ?? []) {
					expect(alternative.label).toMatch(/^[ABC]$/);
					for (const swatch of alternative.swatches ?? []) expect(swatch).toMatch(/^#[0-9A-F]{6}$/);
				}
			}
		}
	});
});
