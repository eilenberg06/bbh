// The guided route's one decision: which screen comes now. Walked on both fixtures with the real
// audit rules, so the order is the audit's own, and compared with the server's "Next:" line.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEVERITY_RANK, open, restatesRequirement, type Area, type Finding } from './audit.ts';
import { AREAS, STEPS, STRATEGY_FIELDS, nextStep, type Draft, type Option, type OptionStep, type Origin } from './brand.ts';
import { existingSources } from './existing-fixture.ts';
import { GATES, gateStates, readyToSignOff } from './gates.ts';
import { canPutOff, guideProgress, guideQueue, guideStep, stepId, stepOf, viewOfStep, type GuideLocal, type GuideStep } from './guide.ts';
import type { Source } from './intake.ts';
import { RULES } from './server/audit/index.ts';
import { guide } from './server/draft.ts';
import type { BoardView, StudioState } from './studio.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const logoSvg = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');
const haldeBoard = () => {
	const stored = JSON.parse(readFileSync('fixtures/fresh/board.json', 'utf8')) as { ideas: BoardView['ideas']; logos: { n: number; drawn: boolean }[] };
	return { ideas: stored.ideas, logos: stored.logos } as unknown as BoardView;
};
const NO_BOARD: BoardView = { ideas: [], logos: [] };

/** The audit as `audit()` in `server/audit/index.ts` runs it, on a brand held in memory. */
const AREA_ORDER: Area[] = ['sources', ...AREAS, 'assets'];
async function audited(draft: Draft, sources: Source[]): Promise<Finding[]> {
	const context = { draft, sources, extracts: [], logoSvg: draft.chosen.logo === undefined ? undefined : logoSvg };
	const accepted = new Set(draft.accepted ?? []);
	const findings = (await Promise.all(RULES.map((rule) => rule.check(context)))).flat().map((finding) => ({ ...finding, accepted: accepted.has(finding.id) }));
	return findings.sort(
		(a, b) =>
			Number(a.accepted) - Number(b.accepted) ||
			SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
			AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area) ||
			a.id.localeCompare(b.id)
	);
}

/** The state as `studioState()` puts it together, from what a test holds. */
function stateOf(draft: Draft | null, more: { sources?: Source[]; findings?: Finding[]; board?: BoardView; agent?: boolean } = {}): StudioState {
	const sources = more.sources ?? [];
	const findings = more.findings ?? [];
	const next = draft ? nextStep(draft) : 'start';
	return {
		draft,
		sources,
		findings,
		gates: draft ? gateStates(draft, findings, sources) : [],
		completeness: 0,
		next: draft && next === 'done' && draft.stale.length ? draft.stale[0] : next,
		guide: guide(draft ?? undefined, { sources, findings }),
		board: more.board ?? NO_BOARD,
		logo: null,
		agent: more.agent ?? false
	};
}
const withAudit = async (draft: Draft, sources: Source[] = [], board: BoardView = haldeBoard()) =>
	stateOf(draft, { sources, board, findings: await audited(draft, sources) });

const source = (status: Source['status']): Source => ({ id: `text-${status}`, kind: 'text', name: 'Leaflet', addedAt: '', status });
const finding = (id: string, area: Finding['area'], severity: Finding['severity'], accepted = false): Finding => ({
	id,
	rule: id.split(':')[0],
	area,
	kind: 'wrong',
	severity,
	title: id,
	detail: '',
	fix: '',
	accepted
});
const captured = (confidence = 0.9): Origin => ({ from: 'captured', sources: ['website-1'], confidence });
const options = (step: OptionStep, origin?: Origin): Option[] =>
	(['A', 'B', 'C'] as const).map((label) => ({ label, title: `${step} ${label}`, reason: 'r', value: fresh().chosen[step]!, ...(origin ? { origin } : {}) }));
const idOf = (state: StudioState, local?: GuideLocal) => stepId(guideStep(state, local));

describe('before there is a brand', () => {
	it('asks which way in when nothing is there', () => {
		const state = stateOf(null);
		expect(guideStep(state)).toEqual({ kind: 'way' });
		expect(guideStep(state, {})).toEqual({ kind: 'way' });
		expect(guideProgress(state)).toEqual({ done: 0, of: GATES.length });
		expect(guideQueue(state)).toEqual([]);
	});

	it('asks for the idea on one way and for a source on the other', () => {
		expect(guideStep(stateOf(null), { way: 'idea' })).toEqual({ kind: 'ask-text', id: 'idea' });
		expect(guideStep(stateOf(null), { way: 'brand' })).toEqual({ kind: 'add-source' });
	});

	it('waits while a source is read, then offers to adopt', () => {
		expect(guideStep(stateOf(null, { sources: [source('queued')] }))).toEqual({ kind: 'wait', what: 'reading' });
		expect(guideStep(stateOf(null, { sources: [source('read'), source('reading')] }))).toEqual({ kind: 'wait', what: 'reading' });
		expect(guideStep(stateOf(null, { sources: [source('read')] }))).toEqual({ kind: 'adopt' });
		expect(guideStep(stateOf(null, { sources: [source('read'), source('failed')] }), { way: 'brand' })).toEqual({ kind: 'adopt' });
		// Nothing could be read: another source is the only way on.
		expect(guideStep(stateOf(null, { sources: [source('failed')] }))).toEqual({ kind: 'add-source' });
	});

	it('waits while the brand is adopted', () => {
		const state = stateOf(null, { sources: existingSources() });
		expect(guideStep(state)).toEqual({ kind: 'adopt' });
		expect(guideStep(state, { busy: ['adopt_brand'] })).toEqual({ kind: 'wait', what: 'adopting' });
	});
});

describe('a brand from an idea, rewound from the finished fixture', () => {
	it('is signed off at the end and done once published', async () => {
		const state = await withAudit(fresh());
		const openNow = open(state.findings, 'nice');
		// Halde's findings block nothing; each is shown before the sign-off, in the audit's order.
		expect(openNow.length).toBeGreaterThan(0);
		expect(guideQueue(state).map(stepId)).toEqual(openNow.map((entry) => `finding:${entry.id}`));
		expect(guideStep(state)).toEqual({ kind: 'finding', finding: openNow[0] });
		const later = openNow.map((entry) => `finding:${entry.id}`);
		expect(readyToSignOff(state.gates)).toBe(true);
		expect(guideStep(state, { later })).toEqual({ kind: 'sign-off', leftOpen: openNow });
		const accepted = await withAudit({ ...fresh(), accepted: openNow.map((entry) => entry.id) });
		expect(guideStep(accepted)).toEqual({ kind: 'sign-off', leftOpen: [] });
		const published = await withAudit({ ...fresh(), published: { at: '2026-11-20T10:00:00.000Z' } });
		expect(guideStep(published)).toEqual({ kind: 'done' });
		expect(guideProgress(published)).toEqual({ done: GATES.length, of: GATES.length });
	});

	it('comes to the logo without one: ideas first, then the drawings', async () => {
		const draft = fresh();
		delete draft.chosen.logo;
		expect(guideStep(await withAudit(draft, [], NO_BOARD))).toEqual({ kind: 'logo', phase: 'ideas' });
		expect(guideStep(await withAudit(draft))).toEqual({ kind: 'logo', phase: 'drawn' });
		expect(guideStep(await withAudit(draft), { busy: ['draw_logo'] })).toEqual({ kind: 'wait', what: 'drawing' });
		expect(guideStep(await withAudit(draft, [], NO_BOARD), { busy: ['show_ideas'] })).toEqual({ kind: 'wait', what: 'writing' });
	});

	it('asks for three at each option step, then for the pick, going backwards through the steps', async () => {
		const draft = fresh();
		delete draft.chosen.logo;
		for (const step of [...STEPS].reverse()) {
			delete draft.chosen[step];
			if (step === 'values') {
				expect(guideStep(await withAudit(draft))).toEqual({ kind: 'pick-many', id: 'values' });
				draft.candidates = [{ value: 'Plain', meaning: 'm', keywords: [] }];
				expect(guideStep(await withAudit(draft))).toEqual({ kind: 'pick-many', id: 'values' });
				draft.candidates = [];
				continue;
			}
			const state = await withAudit(draft);
			expect(guideStep(state)).toEqual({ kind: 'propose', step });
			expect(viewOfStep(guideStep(state))).toBe(step);
			expect(guideStep(state, { busy: [`propose_${step}`] })).toEqual({ kind: 'wait', what: 'writing' });
			expect(viewOfStep({ kind: 'wait', what: 'writing' }, state)).toBe(step);
			(draft.options as Record<string, Option[]>)[step] = options(step);
			expect(guideStep(await withAudit(draft))).toEqual({ kind: 'pick-one', step, options: draft.options[step], decided: false });
			delete draft.options[step];
		}
	});

	it('asks for the first missing strategy section, texts as texts and lists as lists', async () => {
		const draft = fresh();
		for (const step of STEPS) delete draft.chosen[step];
		delete draft.chosen.logo;
		for (const field of [...STRATEGY_FIELDS].reverse()) {
			delete draft.strategy[field];
			const step = guideStep(await withAudit(draft));
			expect(step).toEqual({ kind: field === 'competitors' || field === 'personality' ? 'pick-words' : 'ask-text', id: `strategy:${field}` });
			expect(viewOfStep(step)).toBe('strategy');
		}
		// Every missing section is a screen of its own; nothing after the strategy is offered yet.
		expect(guideQueue(await withAudit(draft)).map(stepId)).toEqual(STRATEGY_FIELDS.map((field) => `strategy:${field}`));
	});

	it('is led the same with and without a model', async () => {
		const draft = fresh();
		delete draft.chosen.voice;
		delete draft.chosen.imagery;
		delete draft.chosen.logo;
		const state = await withAudit(draft);
		expect(guideStep({ ...state, agent: true })).toEqual(guideStep({ ...state, agent: false }));
		expect(guideStep(state)).toEqual({ kind: 'propose', step: 'voice' });
	});

	it('shows a decision marked for a second look as its finding, which cannot be put off', async () => {
		const draft = fresh();
		draft.stale = ['colors'];
		const state = await withAudit(draft);
		const step = guideStep(state);
		expect(stepId(step)).toBe('finding:step-stale:colors');
		expect(canPutOff(state, step)).toBe(false);
		const everything = guideQueue(state).map(stepId);
		expect(idOf(state, { later: everything })).toBe('finding:step-stale:colors');
		// New options for it are the pick itself.
		draft.options.colors = options('colors') as Draft['options']['colors'];
		expect(guideStep(await withAudit(draft))).toMatchObject({ kind: 'pick-one', step: 'colors', decided: true });
	});

	it('offers new options for a decided step after the step that is next', async () => {
		const draft = fresh();
		delete draft.chosen.logo;
		draft.options.fonts = options('fonts') as Draft['options']['fonts'];
		const state = await withAudit(draft);
		const queue = guideQueue(state);
		expect(queue.slice(0, 2).map(stepId)).toEqual(['step:logo', 'step:fonts']);
		expect(queue[1]).toMatchObject({ kind: 'pick-one', decided: true });
		expect(canPutOff(state, queue[1])).toBe(true);
		expect(canPutOff(state, queue[0])).toBe(false);
	});
});

/** The bakery's sources with Halde's decisions as if read from them: strategy unsure, voice on the table, motion open. */
function adopted(): Draft {
	const draft = fresh();
	draft.path = 'existing';
	draft.origins = Object.fromEntries(['strategy', ...Object.keys(draft.chosen)].map((area) => [area, captured()]));
	draft.origins.strategy = captured(0.5);
	delete draft.chosen.voice;
	delete draft.origins.voice;
	draft.options.voice = options('voice', captured(0.4)) as Draft['options']['voice'];
	delete draft.chosen.motion;
	delete draft.origins.motion;
	return draft;
}

describe('a brand adopted from its material', () => {
	it('shows what was read once, then follows the order of the "Next:" line', async () => {
		const state = await withAudit(adopted(), existingSources());
		expect(state.guide).toMatch(/what was read/);
		expect(guideStep(state)).toEqual({ kind: 'show-read' });
		expect(viewOfStep(guideStep(state))).toBe('review');
		const seen = ['show-read'];
		const queue = guideQueue(state, { seen }).map(stepId);
		// As the line says it: the unsure readings, what is on the table, the review, what is undecided.
		expect(state.guide.indexOf('Read but not certain')).toBeLessThan(state.guide.indexOf('On the table: voice'));
		expect(state.guide.indexOf('On the table: voice')).toBeLessThan(state.guide.indexOf('review_brand has'));
		expect(queue.slice(0, 2)).toEqual(['finding:captured-unsure:strategy', 'step:voice']);
		expect(guideStep(state, { seen })).toMatchObject({ kind: 'confirm-reading', finding: { id: 'captured-unsure:strategy' } });
		expect(queue).toContain('step:motion');
		// The rest are the open findings in the audit's own order; one that restates a step is that step.
		const expected = open(state.findings, 'nice')
			.filter((entry) => entry.rule !== 'captured-unsure' && entry.id !== 'step-open:voice')
			.map((entry) => (restatesRequirement(entry) ? `step:${entry.area}` : `finding:${entry.id}`));
		expect(queue.slice(2)).toEqual(expected);
	});

	it('walks to the sign-off, each act taking its screen away', async () => {
		const draft = adopted();
		const sources = existingSources();
		const local: GuideLocal = { seen: [] };
		const walked: string[] = [];
		for (let turn = 0; turn < 60; turn++) {
			const state = await withAudit(draft, sources);
			const step: GuideStep = guideStep(state, local);
			walked.push(stepId(step));
			if (step.kind === 'done') break;
			// What the person's act on each screen does to the brand.
			if (step.kind === 'show-read') local.seen!.push(stepId(step));
			else if (step.kind === 'confirm-reading' || step.kind === 'finding') draft.accepted = [...(draft.accepted ?? []), step.finding.id];
			else if (step.kind === 'pick-one') {
				(draft.chosen as Record<string, unknown>)[step.step] = step.options[1].value;
				delete draft.options[step.step];
			} else if (step.kind === 'propose') (draft.options as Record<string, Option[]>)[step.step] = options(step.step);
			else if (step.kind === 'sign-off') {
				expect(readyToSignOff(state.gates)).toBe(true);
				expect(step.leftOpen).toEqual([]);
				draft.published = { at: '2026-11-29T10:00:00.000Z' };
			} else throw new Error(`Unexpected screen ${stepId(step)}`);
		}
		expect(walked.slice(0, 3)).toEqual(['show-read', 'finding:captured-unsure:strategy', 'step:voice']);
		expect(walked.slice(-2)).toEqual(['sign-off', 'done']);
		// Motion is asked for and then picked, under one id; nothing else comes twice.
		expect(walked.filter((id) => id === 'step:motion')).toHaveLength(2);
		expect(new Set(walked).size).toBe(walked.length - 1);
	});

	it('does not show what was read again once the person has worked on the brand', async () => {
		const draft = adopted();
		draft.accepted = ['captured-unsure:strategy'];
		expect(idOf(await withAudit(draft, existingSources()))).toBe('step:voice');
	});

	it('turns the findings that restate open work into that work, also without the audit', () => {
		const draft = adopted();
		delete draft.strategy.vision;
		delete draft.strategy.personality;
		delete draft.chosen.logo;
		const restating = [finding('strategy-missing', 'strategy', 'blocker'), finding('step-open:motion', 'motion', 'blocker'), finding('step-open:voice', 'voice', 'blocker'), finding('step-open:logo', 'logo', 'blocker')];
		const local = { seen: ['show-read'] };
		const withFindings = guideQueue(stateOf(draft, { sources: existingSources(), findings: restating }), local).map(stepId);
		// Voice is on the table, so it comes before the review.
		expect(withFindings).toEqual(['step:voice', 'strategy:vision', 'strategy:personality', 'step:motion', 'step:logo']);
		expect(guideQueue(stateOf(draft, { sources: existingSources() }), local).map(stepId)).toEqual(withFindings);
	});

	it('asks for a source again when every source is gone, and waits for one being read', () => {
		const draft = { ...fresh(), path: 'existing' as const };
		expect(guideStep(stateOf(draft, {}), { seen: ['show-read'] })).toEqual({ kind: 'add-source' });
		expect(guideStep(stateOf(draft, { sources: [source('reading')] }), { seen: ['show-read'] })).toEqual({ kind: 'wait', what: 'reading' });
		expect(guideStep(stateOf(draft, { sources: [source('read')] }), { seen: ['show-read'] })).toEqual({ kind: 'sign-off', leftOpen: [] });
	});
});

describe('putting something off', () => {
	const remark = finding('type-scale', 'fonts', 'nice');
	const worth = finding('logo-dark', 'logo', 'should');
	const blocker = finding('contrast', 'colors', 'blocker');
	const pictures = finding('imagery-pictures', 'assets', 'should');
	const state = () => stateOf({ ...fresh(), path: 'existing' }, { sources: [source('read')], findings: [blocker, worth, pictures, remark] });
	const local = (later: string[]): GuideLocal => ({ seen: ['show-read'], later });

	it('moves it to the back and lists it at the sign-off', () => {
		expect(guideQueue(state(), local([])).map(stepId)).toEqual(['finding:contrast', 'finding:logo-dark', 'finding:imagery-pictures', 'finding:type-scale']);
		expect(guideQueue(state(), local(['finding:logo-dark'])).map(stepId)).toEqual(['finding:contrast', 'finding:imagery-pictures', 'finding:type-scale', 'finding:logo-dark']);
		const rest = stateOf({ ...fresh(), path: 'existing' }, { sources: [source('read')], findings: [worth, remark] });
		expect(idOf(rest, local(['finding:logo-dark']))).toBe('finding:type-scale');
		expect(guideStep(rest, local(['finding:logo-dark', 'finding:type-scale']))).toEqual({ kind: 'sign-off', leftOpen: [worth, remark] });
	});

	it('brings back what blocks, and what a gate lists, before the sign-off', () => {
		const current = state();
		expect(canPutOff(current, { kind: 'finding', finding: blocker })).toBe(false);
		expect(canPutOff(current, { kind: 'finding', finding: pictures })).toBe(false);
		expect(canPutOff(current, { kind: 'finding', finding: worth })).toBe(true);
		expect(canPutOff(current, { kind: 'finding', finding: remark })).toBe(true);
		const all = ['finding:contrast', 'finding:logo-dark', 'finding:imagery-pictures', 'finding:type-scale'];
		// With other work left the blocker waits at the back; with none it comes back.
		expect(idOf(current, local(['finding:contrast']))).toBe('finding:logo-dark');
		expect(idOf(current, local(all))).toBe('finding:contrast');
		const afterBlocker = stateOf({ ...fresh(), path: 'existing' }, { sources: [source('read')], findings: [worth, pictures, remark] });
		expect(idOf(afterBlocker, local(all))).toBe('finding:imagery-pictures');
	});

	it('does not put off a step, a strategy section or the logo', () => {
		const draft = fresh();
		delete draft.chosen.imagery;
		delete draft.chosen.logo;
		const open = stateOf(draft);
		expect(canPutOff(open, guideStep(open))).toBe(false);
		expect(idOf(open, { later: ['step:imagery'] })).toBe('step:imagery');
	});
});

describe('names and places of a screen', () => {
	it('gives every screen a stable id', () => {
		const one = finding('contrast', 'colors', 'blocker');
		expect(stepId({ kind: 'way' })).toBe('way');
		expect(stepId({ kind: 'ask-text', id: 'idea' })).toBe('idea');
		expect(stepId({ kind: 'pick-words', id: 'strategy:competitors' })).toBe('strategy:competitors');
		expect(stepId({ kind: 'pick-many', id: 'values' })).toBe('step:values');
		expect(stepId({ kind: 'propose', step: 'fonts' })).toBe('step:fonts');
		expect(stepId({ kind: 'pick-one', step: 'fonts', options: [], decided: false })).toBe('step:fonts');
		expect(stepId({ kind: 'logo', phase: 'ideas' })).toBe('step:logo');
		expect(stepId({ kind: 'finding', finding: one })).toBe('finding:contrast');
		expect(stepId({ kind: 'confirm-reading', finding: one })).toBe('finding:contrast');
		expect(stepId({ kind: 'wait', what: 'reading' })).toBe('wait:reading');
		expect(stepId({ kind: 'sign-off', leftOpen: [] })).toBe('sign-off');
	});

	it('finds a screen again by its id, in its decided form', () => {
		const accepted = finding('captured-unsure:strategy', 'strategy', 'should', true);
		const state = stateOf(fresh(), { findings: [accepted], board: haldeBoard() });
		expect(stepOf(state, 'step:fonts')).toEqual({ kind: 'pick-one', step: 'fonts', options: [], decided: true });
		expect(stepOf(state, 'step:values')).toEqual({ kind: 'pick-many', id: 'values' });
		expect(stepOf(state, 'step:logo')).toEqual({ kind: 'logo', phase: 'drawn' });
		expect(stepOf(state, 'strategy:audience')).toEqual({ kind: 'ask-text', id: 'strategy:audience' });
		expect(stepOf(state, 'strategy:personality')).toEqual({ kind: 'pick-words', id: 'strategy:personality' });
		expect(stepOf(state, 'finding:captured-unsure:strategy')).toEqual({ kind: 'confirm-reading', finding: accepted });
		expect(stepOf(state, 'finding:gone')).toBeUndefined();
		expect(stepOf(state, 'wait:reading')).toBeUndefined();
		expect(stepOf(stateOf(null), 'way')).toEqual({ kind: 'way' });
		expect(stepOf(stateOf(null), 'step:fonts')).toBeUndefined();
	});

	it('names the studio view that holds the same work', () => {
		expect(viewOfStep({ kind: 'way' })).toBe('collect');
		expect(viewOfStep({ kind: 'ask-text', id: 'idea' })).toBe('collect');
		expect(viewOfStep({ kind: 'add-source' })).toBe('collect');
		expect(viewOfStep({ kind: 'wait', what: 'adopting' })).toBe('collect');
		expect(viewOfStep({ kind: 'wait', what: 'drawing' })).toBe('logo');
		expect(viewOfStep({ kind: 'pick-many', id: 'values' })).toBe('values');
		expect(viewOfStep({ kind: 'logo', phase: 'drawn' })).toBe('logo');
		expect(viewOfStep({ kind: 'finding', finding: finding('contrast', 'colors', 'blocker') })).toBe('review');
		expect(viewOfStep({ kind: 'sign-off', leftOpen: [] })).toBe('finish');
		expect(viewOfStep({ kind: 'done' })).toBe('finish');
	});
});
