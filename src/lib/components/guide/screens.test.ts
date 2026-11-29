// The guide's small page decisions: the piece per step, the trail for "Back", what is kept in the browser.
import { describe, expect, it } from 'vitest';
import { APPLICATIONS } from '#lib/components/kit/applications/applications.ts';
import { STEPS, type OptionStep } from '#lib/brand.ts';
import { keptKey, parseKept, pieceFor, screenKey, screenTitle, visit } from './screens.ts';

const OPTION_STEPS = STEPS.filter((step): step is OptionStep => step !== 'values');

describe('pieceFor', () => {
	it('names a piece the kit really has, for every option step', () => {
		const names = new Set(APPLICATIONS.map((app) => app.name));
		for (const step of OPTION_STEPS) expect(names.has(pieceFor(step)), step).toBe(true);
	});

	it('shows type and colour on a landing page, form on an app screen, words and pictures on a post', () => {
		expect(pieceFor('fonts')).toBe('landing');
		expect(pieceFor('colors')).toBe('landing');
		expect(pieceFor('roundness')).toBe('app-screen');
		expect(pieceFor('surface')).toBe('app-screen');
		expect(pieceFor('motion')).toBe('app-screen');
		expect(pieceFor('voice')).toBe('post');
		expect(pieceFor('imagery')).toBe('post');
	});
});

describe('visit', () => {
	it('adds a screen once, at its latest place', () => {
		let trail: string[] = [];
		for (const id of ['way', 'idea', 'strategy:purpose', 'idea']) trail = visit(trail, id);
		expect(trail).toEqual(['way', 'strategy:purpose', 'idea']);
	});

	it('leaves waits out and does not repeat the screen that is open', () => {
		const trail = visit(['step:fonts'], 'wait:writing');
		expect(trail).toEqual(['step:fonts']);
		expect(visit(trail, 'step:fonts')).toBe(trail);
	});
});

describe('parseKept', () => {
	it('reads what was kept', () => {
		expect(parseKept(JSON.stringify({ way: 'idea', later: ['finding:a', 'finding:a'], seen: ['show-read'] }))).toEqual({
			way: 'idea',
			later: ['finding:a'],
			seen: ['show-read']
		});
	});

	it('takes anything else for nothing', () => {
		const nothing = { later: [], seen: [] };
		expect(parseKept(null)).toEqual(nothing);
		expect(parseKept('not json')).toEqual(nothing);
		expect(parseKept('[1,2]')).toEqual(nothing);
		expect(parseKept(JSON.stringify({ way: 'other', later: 'x', seen: [1, 'a'] }))).toEqual({ later: [], seen: ['a'] });
	});

	it('keeps brands apart', () => {
		expect(keptKey('halde')).not.toBe(keptKey('lumen'));
	});
});

describe('screen names', () => {
	it('tells asking for options from picking one', () => {
		expect(screenKey({ kind: 'propose', step: 'fonts' })).not.toBe(screenKey({ kind: 'pick-one', step: 'fonts', options: [], decided: false }));
	});

	it('names a strategy section and a step in words', () => {
		expect(screenTitle({ kind: 'ask-text', id: 'strategy:purpose' })).toBe('Purpose');
		expect(screenTitle({ kind: 'propose', step: 'colors' })).toBe('Colour');
	});
});
