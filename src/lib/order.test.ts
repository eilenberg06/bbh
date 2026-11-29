// The ordering helpers the server's "Next:" line and the guided route share: what is on the table,
// what is undecided, when an adopted brand is still untouched, and which findings are about what.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from './audit.ts';
import type { Draft, Origin } from './brand.ts';
import type { Source } from './intake.ts';
import { decidedArea, onTable, readOnTable, reopened, stillReading, undecided, undecidedAreas, unsure, untouched } from './order.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const captured: Origin = { from: 'captured', sources: ['website-1'], confidence: 0.9 };
const option = (origin?: Origin) => ({ label: 'A' as const, title: 'A', reason: '', value: {} as never, ...(origin ? { origin } : {}) });
const finding = (id: string, area: Finding['area'], severity: Finding['severity'], accepted = false): Finding => ({
	id,
	rule: id.split(':')[0],
	area,
	kind: 'unclear',
	severity,
	title: id,
	detail: '',
	fix: '',
	accepted
});

/** Halde as if it had been adopted: every decision read from the material. */
function adopted(): Draft {
	const draft = fresh();
	draft.path = 'existing';
	draft.origins = Object.fromEntries(['strategy', ...Object.keys(draft.chosen)].map((area) => [area, captured]));
	return draft;
}

describe('what is on the table', () => {
	it('names the steps with options, and the values when candidates wait', () => {
		const draft = fresh();
		expect(onTable(draft)).toEqual([]);
		draft.options.voice = [option()];
		draft.options.fonts = [option(captured)];
		draft.candidates = [{ value: 'Plain', meaning: '', keywords: [] }];
		expect(onTable(draft)).toEqual(['values', 'fonts', 'voice']);
		expect(readOnTable(draft)).toEqual(['fonts']);
	});

	it('calls a decided step with options reopened unless it is the next one', () => {
		const draft = fresh();
		draft.options.fonts = [option()];
		draft.options.voice = [option()];
		expect(reopened(draft, 'done')).toEqual(['fonts', 'voice']);
		expect(reopened(draft, 'voice')).toEqual(['fonts']);
	});
});

describe('what is undecided', () => {
	it('is nothing for a finished brand', () => {
		expect(undecidedAreas(fresh())).toEqual([]);
		expect(undecided(fresh())).toEqual([]);
	});

	it('lists the strategy, the steps and the logo in the order of the work', () => {
		const draft = fresh();
		delete draft.strategy.vision;
		delete draft.chosen.colors;
		delete draft.chosen.logo;
		expect(undecidedAreas(draft)).toEqual(['strategy', 'colors', 'logo']);
		expect(undecided(draft)).toEqual(['strategy (vision)', 'colors', 'logo']);
		draft.strategy = {};
		expect(undecided(draft)[0]).toBe('the strategy');
	});

	it('counts an area as decided for the findings about it', () => {
		const draft = fresh();
		delete draft.chosen.voice;
		delete draft.chosen.logo;
		expect(decidedArea(draft, 'voice')).toBe(false);
		expect(decidedArea(draft, 'logo')).toBe(false);
		expect(decidedArea(draft, 'fonts')).toBe(true);
		expect(decidedArea(draft, 'strategy')).toBe(true);
		expect(decidedArea(draft, 'sources')).toBe(true);
		expect(decidedArea(draft, 'assets')).toBe(true);
		draft.strategy.personality = [];
		expect(decidedArea(draft, 'strategy')).toBe(false);
	});
});

describe('an adopted brand nobody has touched', () => {
	it('is untouched while every decision is the reading', () => {
		expect(untouched(adopted())).toBe(true);
		const open = adopted();
		delete open.chosen.voice;
		open.options.voice = [option(captured)];
		expect(untouched(open)).toBe(true);
	});

	it('is touched by an accepted finding, a decision of the person, or an option proposed here', () => {
		const accepted = adopted();
		accepted.accepted = ['captured-unsure:strategy'];
		expect(untouched(accepted)).toBe(false);
		const decided = adopted();
		delete decided.origins!.fonts;
		expect(untouched(decided)).toBe(false);
		const written = adopted();
		written.origins!.strategy = { from: 'person', sources: [], confidence: 1 };
		expect(untouched(written)).toBe(false);
		const proposed = adopted();
		proposed.options.voice = [option()];
		expect(untouched(proposed)).toBe(false);
		const logo = adopted();
		delete logo.origins!.logo;
		expect(untouched(logo)).toBe(false);
	});
});

describe('findings and sources', () => {
	it('keeps the unsure readings that are still open', () => {
		const findings = [
			finding('captured-unsure:strategy', 'strategy', 'should'),
			finding('captured-unsure:values', 'values', 'should', true),
			finding('type-scale', 'fonts', 'nice')
		];
		expect(unsure(findings).map((entry) => entry.id)).toEqual(['captured-unsure:strategy']);
	});

	it('knows which sources are still being read', () => {
		const source = (id: string, status: Source['status']): Source => ({ id, kind: 'text', name: id, addedAt: '', status });
		const sources = [source('a', 'queued'), source('b', 'reading'), source('c', 'read'), source('d', 'failed')];
		expect(stillReading(sources).map((entry) => entry.id)).toEqual(['a', 'b']);
	});
});
