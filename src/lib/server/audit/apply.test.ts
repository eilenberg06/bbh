import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Finding } from '#lib/audit.ts';
import type { Draft } from '#lib/brand.ts';
import { SIGN_OFF_MISSING, gateStates } from '#lib/gates.ts';
import {
	changes,
	findAlternative,
	findFinding,
	findingText,
	gateNeeds,
	gateOf,
	gatesText,
	reviewText,
	signOffAnswer,
	type Standing
} from './apply.ts';

enterBrand();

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
		expect(gateOf('colors')).toBe('colors');
		expect(gateOf('strategy')).toBe('strategy');
		expect(gateOf('values')).toBe('values');
		expect(gateOf('logo')).toBe('logo');
		expect(gateOf('assets')).toBe('assets');
	});

	it('puts the sources with the assets, whose gate asks for the material to be in order', () => {
		expect(gateOf('sources')).toBe('assets');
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
		const colour = text.indexOf('## Colour');
		expect(colour).toBeGreaterThan(-1);
		expect(text.indexOf('contrast:primary')).toBeGreaterThan(colour);
		expect(text).toContain('## Roundness: not reached yet (Colour comes first). Its own work is done.');
		expect(text).toContain('apply_fix');
	});

	it('says plainly when nothing is open and only the sign-off is left', () => {
		const text = reviewText(standingOf(fresh(), []));
		expect(text).toContain('nothing open');
		expect(text).toContain('Everything is ready: nothing is open, and what is left is the sign-off.');
		expect(text).toContain('publish_brand signs it off');
		expect(text).not.toContain('can be published');
	});

	it('says when the design system is signed off', () => {
		const draft = { ...fresh(), published: { at: '2026-11-01T10:00:00.000Z' } };
		const text = reviewText(standingOf(draft, []));
		expect(text).toContain('Signed off on 2026-11-01: the design system is released.');
		expect(text).toContain('Nothing is open, every gate is passed, and the design system is signed off.');
	});

	it('filters by area and by severity, leaving out gates with nothing to show', () => {
		const byArea = reviewText(standingOf(fresh(), [contrast, remark]), { area: 'voice' });
		expect(byArea).toContain('voice-long');
		expect(byArea).not.toContain('contrast:primary');
		expect(byArea).not.toContain('## Colour');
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
		expect(reviewText(standingOf(draft, [contrast]))).toContain('Signed off on 2026-11-01, but since then something was changed or found that holds a gate.');
	});
});

describe('gatesText', () => {
	it('names every gate, what it needs and the gate being worked on', () => {
		const text = gatesText(standingOf(fresh(), [contrast]));
		expect(text).toContain('Collect (collect): passed');
		expect(text).toContain('Colour (colors): being worked on');
		expect(text).toContain('- resolve or accept contrast:primary');
		expect(text).toContain('Being worked on: Colour.');
	});

	it('names a finding once: under its gate, and only counted by the gate that looks at everything', () => {
		const states = gateStates(fresh(), [contrast], []);
		const signoff = states.find((state) => state.gate.id === 'signoff')!;
		expect(gateNeeds(signoff, [contrast])).toEqual([SIGN_OFF_MISSING, 'in the gates before it, 1 blocking finding to resolve or accept']);
	});

	it('keeps what a gate needs besides findings in its own words', () => {
		const draft = fresh();
		delete draft.chosen.logo;
		const logo = gateStates(draft, [], []).find((state) => state.gate.id === 'logo')!;
		expect(gateNeeds(logo, [])).toEqual(['no final logo is chosen']);
	});

	it('offers the sign-off when nothing else is left, and says when it is given', () => {
		const ready = gatesText(standingOf(fresh(), []));
		expect(ready).toContain('Sign-off (signoff): being worked on');
		expect(ready).toContain('publish_brand signs it off');
		const signed = gatesText(standingOf({ ...fresh(), published: { at: '2026-11-01T10:00:00.000Z' } }, []));
		expect(signed).toContain('Sign-off (signoff): passed');
		expect(signed).toContain('Signed off on 2026-11-01');
	});

	it('says a later gate whose own work is done only waits', () => {
		const draft = { ...fresh(), strategy: {} };
		expect(gatesText(standingOf(draft, []))).toContain('Typography (fonts): not reached yet, but its own work is done');
	});
});

describe('signOffAnswer', () => {
	const origin = 'http://studio.test';

	it('lets a ready brand be signed off', () => {
		expect(signOffAnswer(standingOf(fresh(), []), origin)).toBeUndefined();
	});

	it('refuses with what is missing, never naming the sign-off itself', () => {
		const answer = signOffAnswer(standingOf(fresh(), [contrast]), origin)!;
		expect(answer.isError).toBe(true);
		expect(answer.text).toContain('cannot be signed off yet');
		expect(answer.text).toContain('Colour:\n  - resolve or accept contrast:primary');
		expect(answer.text).not.toContain(SIGN_OFF_MISSING);
	});

	it('says when it is signed off already, and when something broke since', () => {
		const draft = { ...fresh(), published: { at: '2026-11-01T10:00:00.000Z' } };
		const done = signOffAnswer(standingOf(draft, []), origin)!;
		expect(done).toMatchObject({ isError: false });
		expect(done.text).toContain('already signed off, since 2026-11-01');
		expect(done.text).toContain(`${origin}/b/test/kit`);
		const broken = signOffAnswer(standingOf(draft, [contrast]), origin)!;
		expect(broken.isError).toBe(true);
		expect(broken.text).toContain('was signed off on 2026-11-01, but since then');
		expect(broken.text).toContain('contrast:primary');
	});
});

describe('changes', () => {
	it('says the finding is resolved, what is new and which gate is passed now', () => {
		const lines = changes(standingOf(fresh(), [contrast]), standingOf(fresh(), [remark]), contrast.id).join('\n');
		expect(lines).toContain('"contrast:primary" is resolved.');
		expect(lines).toContain('New since: voice-long');
		// Resolving it lets every gate through that only waited for Colour, in one line.
		expect(lines).toContain('Gates now passed: Colour, Roundness, Surface, Motion, Voice, Imagery, Logo, Assets.');
		expect(lines).toContain('Nothing blocks the sign-off any more, but 1 remark is still open');
	});

	it('says the finding is still open', () => {
		const lines = changes(standingOf(fresh(), [contrast]), standingOf(fresh(), [contrast]), contrast.id).join('\n');
		expect(lines).toContain('is still open');
	});
});
