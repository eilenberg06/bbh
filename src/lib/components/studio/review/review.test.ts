// Tests for the review panel's grouping, filters, gate summaries and what changed after an action.
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import { GATES, type Gate, type GateState } from '#lib/gates.ts';
import {
	NO_FILTER,
	areaName,
	blocks,
	foldDetail,
	gateOfArea,
	groupByGate,
	matches,
	outcomeLines,
	outcomeOf,
	shownGroups,
	statusOf,
	summaryOf,
	tallyLine,
	viewOf
} from './review.ts';

const finding = (over: Partial<Finding> & Pick<Finding, 'id' | 'area'>): Finding => ({
	rule: over.id.split(':')[0],
	kind: 'missing',
	severity: 'blocker',
	title: `${over.id} title`,
	detail: '',
	fix: 'Do it.',
	accepted: false,
	...over
});

const state = (gate: Gate, over: Partial<GateState> = {}): GateState => ({ gate, reached: true, passed: false, missing: [], ...over });

// One gate per step, as the gates are meant to become.
const PER_STEP: Gate[] = [
	{ id: 'collect', title: 'Collect', note: '', needs: [{ kind: 'material' }] },
	{ id: 'strategy', title: 'Strategy', note: '', needs: [{ kind: 'strategy' }] },
	{ id: 'fonts', title: 'Typography', note: '', needs: [{ kind: 'steps', steps: ['fonts'] }, { kind: 'audit', areas: ['fonts'], atLeast: 'blocker' }] },
	{ id: 'colors', title: 'Colour', note: '', needs: [{ kind: 'steps', steps: ['colors'] }] },
	{ id: 'logo', title: 'Logo', note: '', needs: [{ kind: 'logo' }] },
	{ id: 'complete', title: 'Complete', note: '', needs: [{ kind: 'audit', atLeast: 'blocker' }] }
];

describe('gateOfArea', () => {
	it('follows the gates of today: each decision in its own gate, sources and assets in Assets', () => {
		expect(gateOfArea('sources', GATES)).toBe('assets');
		expect(gateOfArea('assets', GATES)).toBe('assets');
		for (const area of ['strategy', 'values', 'fonts', 'colors', 'roundness', 'surface', 'motion', 'voice', 'imagery', 'logo'] as const)
			expect(gateOfArea(area, GATES)).toBe(area);
	});

	it('follows gates of one step each, also where a gate has no audit of its own', () => {
		expect(gateOfArea('fonts', PER_STEP)).toBe('fonts');
		expect(gateOfArea('colors', PER_STEP)).toBe('colors');
		expect(gateOfArea('strategy', PER_STEP)).toBe('strategy');
		expect(gateOfArea('logo', PER_STEP)).toBe('logo');
		expect(gateOfArea('sources', PER_STEP)).toBe('collect');
		// Nothing asks for the voice: the gate that looks at everything takes it.
		expect(gateOfArea('voice', PER_STEP)).toBe('complete');
	});

	it('has no gate when there are none', () => {
		expect(gateOfArea('fonts', [])).toBeUndefined();
	});
});

describe('groupByGate', () => {
	const findings = [
		finding({ id: 'step-open:fonts', area: 'fonts' }),
		finding({ id: 'type-scale', area: 'fonts', kind: 'unclear', severity: 'nice' }),
		finding({ id: 'colors-contrast', area: 'colors', kind: 'wrong', severity: 'should', accepted: true })
	];
	const gates = PER_STEP.map((gate) =>
		gate.id === 'fonts'
			? state(gate, { missing: ['not decided: fonts', 'fonts: step-open:fonts title'] })
			: gate.id === 'complete'
				? state(gate, { reached: false, missing: ['fonts: step-open:fonts title'] })
				: state(gate, { passed: true })
	);

	it('puts every finding in its gate and keeps the gates in order', () => {
		const groups = groupByGate(gates, findings, NO_FILTER);
		expect(groups.map((group) => group.state.gate.id)).toEqual(PER_STEP.map((gate) => gate.id));
		expect(groups[2].findings.map((entry) => entry.id)).toEqual(['step-open:fonts', 'type-scale']);
		// Accepted findings are hidden unless asked for, but still known to the gate.
		expect(groups[3].findings).toEqual([]);
		expect(groups[3].open).toEqual([]);
	});

	it('separates what a gate needs besides its findings, and what holds it from before', () => {
		const groups = groupByGate(gates, findings, NO_FILTER);
		expect(groups[2].besides).toEqual(['not decided: fonts']);
		expect(groups[5].waitingOn).toBe(1);
		expect(summaryOf(groups[2], gates)).toBe('Needs: 1 finding to resolve or accept; not decided: fonts.');
		expect(summaryOf(groups[5], gates)).toBe('Typography comes first. Needs: 1 blocking finding of the gates before it.');
		expect(summaryOf(groups[0], gates)).toBe('Passed. Nothing open.');
	});

	it('filters by kind, severity and accepted', () => {
		expect(groupByGate(gates, findings, { ...NO_FILTER, kind: 'unclear' })[2].findings.map((entry) => entry.id)).toEqual(['type-scale']);
		expect(groupByGate(gates, findings, { ...NO_FILTER, severity: 'blocker' })[2].findings.map((entry) => entry.id)).toEqual([
			'step-open:fonts'
		]);
		expect(groupByGate(gates, findings, { ...NO_FILTER, accepted: true })[3].findings.map((entry) => entry.id)).toEqual(['colors-contrast']);
		expect(matches(findings[2], NO_FILTER)).toBe(false);
	});

	it('sums up a passed gate with remarks left', () => {
		const passed = gates.map((gate) => (gate.gate.id === 'fonts' ? { ...gate, passed: true, missing: [] } : gate));
		const group = groupByGate(passed, [findings[1]], NO_FILTER)[2];
		expect(summaryOf(group, passed)).toBe('Passed. 1 remark left that does not block it.');
	});
});

describe('the small helpers', () => {
	it('counts what is open', () => {
		expect(tallyLine([])).toBe('Nothing open');
		expect(
			tallyLine([
				finding({ id: 'a', area: 'fonts' }),
				finding({ id: 'b', area: 'fonts', severity: 'nice' }),
				finding({ id: 'c', area: 'fonts', severity: 'nice' }),
				finding({ id: 'd', area: 'fonts', accepted: true })
			])
		).toBe('3 open: 1 blocking, 2 remarks');
	});

	it('knows which findings block a gate', () => {
		const states = GATES.map((gate) => state(gate));
		expect(blocks(finding({ id: 'a', area: 'colors' }), states)).toBe(true);
		expect(blocks(finding({ id: 'a', area: 'colors', severity: 'should' }), states)).toBe(false);
		expect(blocks(finding({ id: 'a', area: 'colors', accepted: true }), states)).toBe(false);
	});

	it('names the gate status, with a later gate whose own work is done', () => {
		const states = GATES.slice(0, 5).map((gate, index) =>
			state(gate, { passed: index === 0, reached: index <= 1, missing: index === 0 || index === 3 ? [] : ['not decided'] })
		);
		expect(states.map((entry) => statusOf(entry, states))).toEqual(['passed', 'current', 'later', 'waiting', 'later']);
	});

	it('finds the panel and the name of an area', () => {
		expect(viewOf('fonts')).toBe('fonts');
		expect(viewOf('logo')).toBe('logo');
		expect(viewOf('strategy')).toBe('strategy');
		expect(viewOf('assets')).toBe('collect');
		expect(viewOf('sources')).toBe('collect');
		expect(areaName('colors')).toBe('Colour');
		expect(areaName('assets')).toBe('Assets');
	});
});

describe('outcomeOf', () => {
	const gate = GATES.find((entry) => entry.id === 'colors')!;
	const a = finding({ id: 'colors-contrast', area: 'colors', kind: 'wrong' });
	const b = finding({ id: 'colors-near', area: 'colors', kind: 'unclear', severity: 'should' });
	const c = finding({ id: 'type-scale', area: 'fonts', severity: 'nice' });

	it('says what a fix resolved, what it brought and which gate moved', () => {
		const outcome = outcomeOf(
			a.id,
			{ findings: [a, b], gates: [state(gate)] },
			{ findings: [c], gates: [state(gate, { passed: true })] }
		);
		expect(outcome).toMatchObject({ resolved: true, accepted: false, passed: ['Colour'], lost: [] });
		expect(outcome.alsoResolved.map((entry) => entry.id)).toEqual(['colors-near']);
		expect(outcome.fresh.map((entry) => entry.id)).toEqual(['type-scale']);
		expect(outcomeLines(outcome)).toEqual([
			'Also resolved: colors-near title.',
			'Now passed: Colour.',
			'New because of it: type-scale title.'
		]);
	});

	it('knows an accepted finding from a resolved one', () => {
		const outcome = outcomeOf(a.id, { findings: [a], gates: [] }, { findings: [{ ...a, accepted: true }], gates: [] });
		expect(outcome).toMatchObject({ resolved: false, accepted: true });
		expect(outcomeLines(outcome)).toEqual([]);
	});
});

describe('foldDetail', () => {
	it('keeps a short detail whole', () => {
		expect(foldDetail('Measured: 13, 14 and 15 px.')).toEqual({ start: 'Measured: 13, 14 and 15 px.', rest: '' });
	});
	it('cuts a long one at a word and keeps all of it for the disclosure', () => {
		const long = 'word '.repeat(100).trim();
		const { start, rest } = foldDetail(long);
		expect(rest).toBe(long);
		expect(start.endsWith('word…')).toBe(true);
		expect(start.length).toBeLessThanOrEqual(281);
	});
});

describe('shownGroups', () => {
	const gates = PER_STEP.map((gate) => state(gate));
	const findings = [
		finding({ id: 'fonts-a', area: 'fonts', severity: 'blocker' }),
		finding({ id: 'fonts-b', area: 'fonts', severity: 'nice' })
	];
	it('leaves out the gates with nothing to show, in the gates\' order', () => {
		const groups = shownGroups(groupByGate(gates, findings, NO_FILTER), gates);
		expect(groups.map((group) => group.state.gate.id)).toEqual(['fonts']);
		expect(groups[0].findings.map((f) => f.id)).toEqual(['fonts-a', 'fonts-b']);
	});
	it('keeps only what holds a gate when asked', () => {
		const groups = shownGroups(groupByGate(gates, findings, NO_FILTER), gates, true);
		expect(groups[0].findings.map((f) => f.id)).toEqual(['fonts-a']);
	});
});
