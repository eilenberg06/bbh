import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import type { StudioState } from '#lib/studio.ts';
import { suggestions, writesEnglish } from './suggest.ts';

const draft = (patch: Partial<Draft> = {}): Draft => ({
	name: 'Halde',
	idea: '',
	material: '',
	createdAt: '',
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: [],
	...patch
});

const state = (patch: Partial<StudioState> = {}): StudioState => ({
	draft: null,
	sources: [],
	findings: [],
	gates: [],
	completeness: 0,
	next: 'start',
	guide: '',
	board: { ideas: [], logos: [] },
	logo: null,
	agent: true,
	...patch
});

const read = { id: 's', kind: 'text', name: 'Leaflet', addedAt: '', status: 'read' } as Source;
const full = {
	purpose: 'p',
	mission: 'm',
	vision: 'v',
	audience: 'a',
	positioning: 'p',
	competitors: [{ name: 'x', colors: '', note: '' }],
	personality: ['calm']
};

describe('suggestions', () => {
	it('asks which way in when there is no brand', () => {
		expect(suggestions(state(), 'collect')).toEqual(['We already have a brand', 'We are starting from an idea', 'How does this work?']);
		expect(suggestions(state({ sources: [read] }), 'collect')[0]).toBe('Take what was read into the brand');
	});

	it('offers to adopt what was read, and to go on', () => {
		const s = state({ draft: draft(), sources: [read], next: 'strategy' });
		expect(suggestions(s, 'collect')).toEqual([
			'Take what was read into the brand',
			'What did you find in the sources?',
			"Let's go on with the strategy"
		]);
	});

	it('follows the open step', () => {
		const onTable = state({
			draft: draft({ strategy: full, options: { fonts: [{} as never, {} as never, {} as never] } }),
			next: 'fonts'
		});
		expect(suggestions(onTable, 'fonts')).toEqual(['Which one would you pick?', 'How do they differ?', 'Show me something different']);
		const empty = state({ draft: draft({ strategy: full }), next: 'colors' });
		expect(suggestions(empty, 'colors')).toEqual(['Suggest three colour options']);
		expect(suggestions(empty, 'fonts')).toEqual(['Suggest three typography options', "Let's go on with the colour"]);
	});

	it('offers to keep a step marked for a second look', () => {
		const s = state({ draft: draft({ strategy: full, stale: ['motion'], chosen: { motion: {} as never } }), next: 'voice' });
		expect(suggestions(s, 'motion').slice(0, 2)).toEqual(['Keep the motion as it is', 'Show me new motion options']);
	});

	it('asks about the missing strategy section first', () => {
		const s = state({ draft: draft({ strategy: { purpose: 'p' } }), next: 'strategy' });
		expect(suggestions(s, 'strategy')).toEqual(["Let's talk about our mission", 'Draft it with me from the idea']);
		// Only a brand with material read is offered to fill from it.
		const withMaterial = state({ draft: draft({ strategy: { purpose: 'p' } }), sources: [read], next: 'strategy' });
		expect(suggestions(withMaterial, 'strategy')).toContain('Fill in what the material already says');
	});

	it('walks through the logo', () => {
		const base = { draft: draft({ strategy: full }), next: 'logo' as const };
		expect(suggestions(state(base), 'logo')).toEqual(['Show me three logo ideas', 'We already have a logo']);
		const drawn = { n: 2, drawn: true } as StudioState['board']['logos'][number];
		expect(suggestions(state({ ...base, board: { ideas: [], logos: [drawn] } }), 'logo')[0]).toBe("Let's use logo 2");
	});

	it('offers to publish when everything is decided', () => {
		const s = state({ draft: draft({ strategy: full }), next: 'done' });
		expect(suggestions(s, 'finish')).toEqual(['Publish the design system', 'What can I download?']);
		expect(suggestions(s, 'fonts')).toContain('What is left before we publish?');
	});

	it('never gives more than three', () => {
		for (const view of ['collect', 'review', 'strategy', 'values', 'fonts', 'logo', 'finish'] as const)
			expect(suggestions(state({ draft: draft(), sources: [read], next: 'strategy' }), view).length).toBeLessThanOrEqual(3);
	});
});

describe('the language of the suggestions', () => {
	const said = (text: string) => [{ role: 'user', text }];

	it('offers English replies only while the person writes English', () => {
		expect(writesEnglish([])).toBe(true);
		expect(writesEnglish(said('We have an idea for a cafe with a bike repair shop.'))).toBe(true);
		expect(writesEnglish(said('Which typefaces did you find, and are they licensed?'))).toBe(true);
		expect(writesEnglish(said('Ich habe eine Idee für ein Café mit Fahrradwerkstatt in Leipzig.'))).toBe(false);
		expect(writesEnglish(said('Nous avons une boulangerie à Lyon depuis vingt ans.'))).toBe(false);
	});

	it('goes by the last message that says something, not a short yes', () => {
		expect(writesEnglish([...said('Für Pendler und Studenten, die ihr Rad reparieren lassen.'), { role: 'user', text: 'ok' }])).toBe(false);
	});
});
