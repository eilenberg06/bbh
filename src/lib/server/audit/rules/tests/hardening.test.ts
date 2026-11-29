// What the hardening pass of the audit changed, each with the case that should trigger and the near
// miss that should not: a colour question a person already answered, a logo whose white name sits
// on its own badge, an unsure reading the person picked, a decision whose material was removed,
// and the plain step names. In this folder because the audit loads every .ts file in rules/ as a rule.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { derivePalette } from '../../../palette.ts';
import type { AuditContext } from '../../index.ts';
import { rules as colorRules } from '../colors.ts';
import { rules as decisionRules } from '../decisions.ts';
import { rules as logoRules, wordsStandOut } from '../logo.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const context = (draft: Draft, more: Partial<AuditContext> = {}): AuditContext => ({ draft, sources: [], extracts: [], ...more });

const run = async (rules: typeof colorRules, given: AuditContext) => (await Promise.all(rules.map((rule) => rule.check(given)))).flat() as Finding[];

const named = (colors: { hex: string; name: string }[]): AuditContext['extracts'] => {
	const extract = { summary: 'Brand guide', notes: [], colors: colors.map((c) => ({ ...c, share: 0, where: 'named in the text' })) };
	const source: Source = { id: 'text-1', kind: 'text', name: 'Brand guide', addedAt: '2026-11-01T00:00:00.000Z', status: 'read', extract };
	return [{ source, extract }];
};

const withPalette = (anchor: string, captured = false) => {
	const draft = fresh();
	draft.chosen.colors = derivePalette({ anchor, harmony: 'analogous', neutral: 'neutral', distance: 'between' });
	if (captured) draft.origins = { colors: { from: 'captured', sources: ['text-1'], confidence: 0.9 } };
	return draft;
};

describe('colours a person already settled', () => {
	const blues = named([
		{ hex: '#2563EB', name: 'Brand blue' },
		{ hex: '#2A66E8', name: 'Web blue' }
	]);

	it('asks about two blues a hair apart while the palette uses neither', async () => {
		const findings = await run(colorRules, context(withPalette('#B4472B'), { extracts: blues }));
		expect(findings.some((finding) => finding.id === 'colors-near:2563eb-2a66e8')).toBe(true);
	});

	it('stays silent once the person picked a palette built on one of them', async () => {
		const findings = await run(colorRules, context(withPalette('#2563EB'), { extracts: blues }));
		expect(findings.some((finding) => finding.rule === 'colors-near')).toBe(false);
	});

	it('still asks when the palette was only read from the material', async () => {
		const findings = await run(colorRules, context(withPalette('#2563EB', true), { extracts: blues }));
		expect(findings.find((finding) => finding.rule === 'colors-near')?.severity).toBe('should');
	});

	it('makes a named colour left out a remark when the chosen brand colour is itself a named one', async () => {
		const two = named([
			{ hex: '#2563EB', name: 'Brand blue' },
			{ hex: '#1E3A8A', name: 'Navy' }
		]);
		const picked = (await run(colorRules, context(withPalette('#2563EB'), { extracts: two }))).find((f) => f.id === 'colors-named');
		expect(picked?.severity).toBe('nice');
		const elsewhere = (await run(colorRules, context(withPalette('#B4472B'), { extracts: two }))).find((f) => f.id === 'colors-named');
		expect(elsewhere?.severity).toBe('should');
	});
});

describe('logo words against what is behind them', () => {
	const badge =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#1f6f54"/><text x="10" y="60" fill="#ffffff" font-family="Georgia, serif" font-size="30">Halde</text></svg>';
	const bare =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M20 20h20v60H20z" fill="#1f6f54"/><text x="10" y="60" fill="#ffffff" font-family="Georgia, serif" font-size="30">Halde</text></svg>';

	it('reads a white name on its own green badge, on a white page', () => {
		// undefined only where the machine has no font at all; then the old page check stands in.
		expect(wordsStandOut(badge, 0, '#ffffff', '#ffffff') ?? true).toBe(true);
	});

	it('does not read a white name straight on a white page', () => {
		expect(wordsStandOut(bare, 0, '#ffffff', '#ffffff') ?? false).toBe(false);
	});

	it('reports the light background only for the bare name', async () => {
		const ids = async (svg: string) => (await run(logoRules, context(fresh(), { logoSvg: svg }))).map((finding) => finding.id);
		expect(await ids(badge)).not.toContain('logo-contrast:light');
		expect(await ids(bare)).toContain('logo-contrast:light');
	});
});

describe('a detailed drawing', () => {
	const svg = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');

	it('offers to draw its own subject again as a flat mark, ready to run', async () => {
		const findings = await run(logoRules, context(fresh(), { logoSvg: svg, logoSubject: 'a green cordless drill, side view' }));
		const detail = findings.find((finding) => finding.id === 'logo-detail')!;
		expect(detail.alternatives?.[0].action).toEqual({
			tool: 'draw_logo',
			input: { name: 'Halde', subject: 'a green cordless drill, side view', stylised: true }
		});
	});

	it('leaves it as advice when nobody knows what an adopted logo shows', async () => {
		const findings = await run(logoRules, context(fresh(), { logoSvg: svg }));
		expect(findings.find((finding) => finding.id === 'logo-detail')!.alternatives?.[0].action).toBeUndefined();
	});
});

describe('decisions', () => {
	it('does not ask to confirm an unsure reading the person picked from the table', async () => {
		const draft = fresh();
		draft.path = 'existing';
		draft.origins = {
			voice: { from: 'captured', sources: ['website-1'], confidence: 0.3 },
			logo: { from: 'captured', sources: ['logo-1'], confidence: 0.5 }
		};
		const sources = ['website-1', 'logo-1'].map((id) => ({ id, kind: 'website', name: id, addedAt: '', status: 'read' }) as Source);
		const ids = (await run(decisionRules, context(draft, { sources }))).map((finding) => finding.id);
		expect(ids).not.toContain('captured-unsure:voice');
		// The logo is adopted whatever the confidence, so that one is still asked.
		expect(ids).toContain('captured-unsure:logo');
	});

	it('asks again about a decision whose every source was removed, not one that keeps a source', async () => {
		const draft = fresh();
		draft.origins = {
			logo: { from: 'captured', sources: ['logo-1'], confidence: 0.95, note: 'The uploaded logo.' },
			colors: { from: 'captured', sources: ['logo-1', 'website-1'], confidence: 0.95 }
		};
		const sources = [{ id: 'website-1', kind: 'website', name: 'site', addedAt: '', status: 'read' } as Source];
		const findings = await run(decisionRules, context(draft, { sources }));
		const removed = findings.filter((finding) => finding.rule === 'origin-removed');
		expect(removed.map((finding) => finding.id)).toEqual(['origin-removed:logo']);
		expect(removed[0].title).toBe('The logo was read from material that has since been removed');
		expect(removed[0].alternatives?.[0].action).toEqual({ tool: 'adopt_brand', input: { redo: ['logo'] } });
	});

	it('names the steps in plain British words', async () => {
		const draft = fresh();
		delete draft.chosen.colors;
		delete draft.chosen.fonts;
		draft.stale = ['voice'];
		const titles = (await run(decisionRules, context(draft))).map((finding) => finding.title);
		expect(titles).toContain('The colours are not decided');
		expect(titles).toContain('The typography is not decided');
		expect(titles).toContain('The voice was decided before an earlier step changed');
	});
});
