import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft } from '#lib/brand.ts';
import { gateStates } from '#lib/gates.ts';
import { changes, findAlternative, findFinding, findingText, gateNeeds, gateOf, gatesText, reviewText, type Standing } from './apply.ts';

// The parts of the audit tools that work on what is given: no store, no server.

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const contrast: Finding = {
	id: 'contrast:primary',
	rule: 'contrast',
	area: 'colors',
	kind: 'wrong',
	severity: 'blocker',
	title: 'White text on the brand colour cannot be read',
	detail: 'Measured 2.9 to 1; text needs 4.5 to 1.',
	evidence: ['palette, light mode'],
	fix: 'Darken the brand colour with propose_colors.',
	alternatives: [
		{ label: 'A', title: 'Darker', note: 'The same hue, darker.', swatches: ['#8a3a22'], action: { tool: 'choose', input: { step: 'colors', label: 'A' } } },
		{ label: 'B', title: 'Ask a designer', note: 'Keep the colour for large type only.' }
	]
};

const remark: Finding = {
	id: 'voice-long',
	rule: 'voice-long',
	area: 'voice',
	kind: 'unclear',
	severity: 'nice',
	title: 'A sample line is long',
	detail: '',
	fix: 'Shorten it with propose_voice.'
};

const standingOf = (draft: Draft, findings: Finding[]): Standing => ({
	draft,
	findings,
	sources: [],
	states: gateStates(draft, findings, [])
});

describe('gateOf', () => {
	it('puts a finding in the first gate whose audit looks at its area', () => {
		expect(gateOf('colors')).toBe('look');
		expect(gateOf('strategy')).toBe('foundation');
		expect(gateOf('logo')).toBe('expression');
		expect(gateOf('assets')).toBe('expression');
	});

	it('puts the sources with collecting', () => {
		expect(gateOf('sources')).toBe('collect');
	});
});

describe('findFinding and findAlternative', () => {
	it('finds by id, ignoring surrounding space', () => {
		expect(findFinding([contrast, remark], ' contrast:primary ').id).toBe('contrast:primary');
	});

	it('names the findings of the same rule when the id is not there', () => {
		expect(() => findFinding([contrast], 'contrast:ring')).toThrow(/contrast:primary/);
	});

	it('says so when the audit finds nothing at all', () => {
		expect(() => findFinding([], 'contrast:ring')).toThrow(/finds nothing/);
	});

	it('takes a label in any case and names the ones there are otherwise', () => {
		expect(findAlternative(contrast, 'a').title).toBe('Darker');
		expect(() => findAlternative(contrast, 'C')).toThrow(/A Darker, B Ask a designer/);
	});

	it('refuses a finding without ways out with its fix', () => {
		expect(() => findAlternative(remark, 'A')).toThrow(/Shorten it/);
	});
});

describe('findingText', () => {
	it('carries id, severity, evidence, fix and every way out with its swatches and tool', () => {
		const text = findingText(contrast);
		expect(text).toContain('[blocker, wrong] contrast:primary');
		expect(text).toContain('Seen in: palette, light mode');
		expect(text).toContain('A. Darker: The same hue, darker. Colours: #8a3a22. (apply_fix runs choose)');
		expect(text).toContain('B. Ask a designer');
		expect(text).toContain('advice only');
	});

	it('marks a remark that blocks no gate', () => {
		expect(findingText(remark)).toContain('does not block');
	});
});

describe('reviewText', () => {
	it('lists findings under their gate and says the gate is held up', () => {
		const text = reviewText(standingOf(fresh(), [contrast, remark]));
		const look = text.indexOf('## Look');
		expect(look).toBeGreaterThan(-1);
		expect(text.indexOf('contrast:primary')).toBeGreaterThan(look);
		expect(text).toContain('## Expression: not reached yet (Look comes first). Nothing else is missing for it.');
		expect(text).toContain('apply_fix');
	});

	it('says plainly when nothing is open and every gate is passed', () => {
		const text = reviewText(standingOf(fresh(), []));
		expect(text).toContain('nothing open');
		expect(text).toContain('publish_brand');
	});

	it('filters by area and by severity, leaving out gates with nothing to show', () => {
		const byArea = reviewText(standingOf(fresh(), [contrast, remark]), { area: 'voice' });
		expect(byArea).toContain('voice-long');
		expect(byArea).not.toContain('contrast:primary');
		expect(byArea).not.toContain('## Look');
		const bySeverity = reviewText(standingOf(fresh(), [contrast, remark]), { severity: 'should' });
		expect(bySeverity).not.toContain('voice-long');
		expect(reviewText(standingOf(fresh(), [remark]), { area: 'colors' })).toContain('Nothing open matches (area colors)');
		expect(bySeverity).toContain('Showing only blocking findings and those worth fixing.');
	});

	it('only names accepted findings unless asked for them', () => {
		const accepted = { ...contrast, accepted: true };
		const text = reviewText(standingOf(fresh(), [accepted]));
		expect(text).toContain('Accepted as they are (1');
		expect(text).not.toContain('White text on the brand colour');
		expect(reviewText(standingOf(fresh(), [accepted]), { include_accepted: true })).toContain('White text on the brand colour');
	});

	it('warns when a published brand no longer passes', () => {
		const draft = { ...fresh(), published: { at: '2026-11-01T10:00:00.000Z' } };
		expect(reviewText(standingOf(draft, [contrast]))).toContain('no longer all pass');
	});
});

describe('gatesText', () => {
	it('names every gate, what it needs and the gate being worked on', () => {
		const text = gatesText(standingOf(fresh(), [contrast]));
		expect(text).toContain('Collect (collect): passed');
		expect(text).toContain('Look (look): being worked on');
		expect(text).toContain('- resolve or accept contrast:primary');
		expect(text).toContain('Being worked on: Look.');
	});

	it('names a finding once: under its gate, and only counted by the gate that looks at everything', () => {
		const states = gateStates(fresh(), [contrast], []);
		const complete = states.find((state) => state.gate.id === 'complete')!;
		expect(gateNeeds(complete, [contrast])).toEqual(['resolve or accept the 1 blocking finding of the gates before it']);
	});

	it('keeps what a gate needs besides findings in its own words', () => {
		const draft = fresh();
		delete draft.chosen.logo;
		const expression = gateStates(draft, [], []).find((state) => state.gate.id === 'expression')!;
		expect(gateNeeds(expression, [])).toEqual(['no final logo is chosen']);
	});

	it('offers publishing when every gate is passed', () => {
		expect(gatesText(standingOf(fresh(), []))).toContain('can be published with publish_brand');
	});
});

describe('changes', () => {
	it('says the finding is resolved, what is new and which gate is passed now', () => {
		const lines = changes(standingOf(fresh(), [contrast]), standingOf(fresh(), [remark]), contrast.id).join('\n');
		expect(lines).toContain('"contrast:primary" is resolved.');
		expect(lines).toContain('New since: voice-long');
		expect(lines).toContain('Gate Look is now passed.');
	});

	it('says the finding is still open', () => {
		const lines = changes(standingOf(fresh(), [contrast]), standingOf(fresh(), [contrast]), contrast.id).join('\n');
		expect(lines).toContain('is still open');
	});
});
