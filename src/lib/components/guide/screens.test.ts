// The guide's small page decisions: the piece per step, the trail for "Back", what is kept in the browser,
// the question a reading asks, the line an option carries, and what "none of these" does.
import { describe, expect, it } from 'vitest';
import { APPLICATIONS } from '#lib/components/kit/applications/applications.ts';
import { STEPS, type OptionStep } from '#lib/brand.ts';
import {
	detailParts,
	keptKey,
	listed,
	noneOfThese,
	noteRequest,
	optionLine,
	othersOf,
	parseKept,
	pieceFor,
	readingQuestion,
	readingWhy,
	screenKey,
	screenTitle,
	strategyRows,
	unseenPresets,
	visit
} from './screens.ts';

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

describe('a reading to confirm', () => {
	it('asks a short question per area, in the brand’s name', () => {
		expect(readingQuestion('strategy', 'Lumen & Rye')).toBe('Is this what Lumen & Rye says about itself?');
		expect(readingQuestion('logo', 'Lumen & Rye')).toBe('Is this Lumen & Rye’s logo?');
		expect(readingQuestion('colors', 'Halde')).toBe('Are these Halde’s colours?');
		expect(readingQuestion('motion', 'Halde')).toBe('Is this Halde’s motion?');
		expect(readingQuestion('values', 'Atlas')).toBe('Are these Atlas’ values?');
		expect(readingQuestion('voice', 'Halde')).toBe('Is this how Halde sounds?');
		for (const area of ['strategy', 'values', 'fonts', 'colors', 'roundness', 'surface', 'motion', 'voice', 'imagery', 'logo'] as const)
			expect(readingQuestion(area, 'Halde').length, area).toBeLessThan(60);
	});

	it('says where it was read and how sure, without numbers', () => {
		for (const area of ['strategy', 'logo', 'colors'] as const) expect(readingWhy(area)).not.toMatch(/\d|%|confidence/);
		expect(readingWhy('strategy', 'from reson8.ai', true)).toBe('Read from reson8.ai; some of it between the lines.');
		expect(readingWhy('logo', 'from logo.svg')).toBe('Read from logo.svg, but not said plainly there.');
	});

	it('lists the strategy in the brand’s words, what was stated first, and names what is missing', () => {
		const { rows, missing } = strategyRows({
			strategy: { purpose: 'Bread for the street.', personality: ['warm', 'dry'], mission: 'Bakes four loaves.', competitors: [{ name: 'Sironi', colors: 'unknown', note: '' }] },
			origins: {
				strategy: {
					from: 'captured',
					sources: [],
					confidence: 0.45,
					note: 'Stated in the material: mission and competitors. Read between the lines, to confirm: purpose and personality. Not answered by the material: vision.'
				}
			}
		});
		expect(rows.map((row) => [row.field, row.basis])).toEqual([
			['mission', 'stated'],
			['competitors', 'stated'],
			['purpose', 'implied'],
			['personality', 'implied']
		]);
		expect(rows.find((row) => row.field === 'personality')?.words).toBe('warm, dry');
		expect(rows.find((row) => row.field === 'competitors')?.words).toBe('Sironi');
		expect(missing).toEqual(['vision', 'audience', 'positioning']);
		expect(listed(missing)).toBe('vision, audience and positioning');
	});

	it('keeps the order of the sections when the note says nothing', () => {
		const { rows } = strategyRows({ strategy: { vision: 'A', purpose: 'B' } });
		expect(rows.map((row) => row.field)).toEqual(['purpose', 'vision']);
		expect(rows[0].basis).toBeUndefined();
	});

	it('sets the quotes of a detail apart and leaves out the confidence', () => {
		const parts = detailParts(
			'Stated in the material: purpose. Read between the lines, to confirm: personality. For example purpose: "Wir haben Toji gegründet, weil die Nachfrage groß ist."; mission: "Toji ist das ERP für Wohnungsunternehmen und Genossenschaften.". (confidence 45%)'
		);
		expect(parts.quotes).toEqual(['Wir haben Toji gegründet, weil die Nachfrage groß ist.', 'Toji ist das ERP für Wohnungsunternehmen und Genossenschaften.']);
		expect(parts.lead).toBe('Stated in the material: purpose. Read between the lines, to confirm: personality.');
		expect(parts.long).toBe(true);
		expect(detailParts('Two blues are used for buttons.')).toEqual({ lead: 'Two blues are used for buttons.', quotes: [], long: false });
		const inline = 'The imagery says "warm light on flour and wood" and no source holds a photograph.';
		expect(detailParts(inline)).toEqual({ lead: inline, quotes: [], long: false });
	});
});

describe('an option on a tile', () => {
	it('carries the first sentence of its reason, cut at a word', () => {
		expect(optionLine('Calm and even. It answers the value Patience.')).toBe('Calm and even.');
		const long = optionLine('#2F6F4E as you picked it, monochrome for precise, maintained, documented and clean (the value Serviced, the value Thrifty).', 60);
		expect(long.length).toBeLessThanOrEqual(60);
		expect(long.endsWith('…')).toBe(true);
		expect(long).not.toMatch(/[,\s]…$/);
		expect(optionLine('')).toBe('');
	});
});

describe('none of these', () => {
	it('asks the assistant for every step where the server has a model', () => {
		for (const step of OPTION_STEPS) expect(noneOfThese(step, true, 0).kind, step).toBe('ask');
	});

	it('without a model: written steps are written, preset steps show others while the set has any', () => {
		expect(noneOfThese('colors', false, 0).kind).toBe('write');
		expect(noneOfThese('voice', false, 0).kind).toBe('write');
		expect(noneOfThese('imagery', false, 0).kind).toBe('write');
		expect(noneOfThese('fonts', false, 10).kind).toBe('others');
		expect(noneOfThese('roundness', false, 2).kind).toBe('others');
		expect(noneOfThese('roundness', false, 0).kind).toBe('none');
		expect(noneOfThese('surface', false, 0)).toMatchObject({ kind: 'none', label: '' });
		expect(noneOfThese('motion', false, 0).hint).toMatch(/all the motion styles/);
	});

	it('names the step and the brand to the assistant and keeps the person’s words', () => {
		const words = noteRequest('colors', 'Halde', 'Warmer, like terracotta');
		expect(words).toContain('colour of Halde');
		expect(words).toContain('Warmer, like terracotta.');
		expect(words).not.toMatch(/\b[a-z]+_[a-z]+\b/);
	});

	it('offers presets not shown yet, then the oldest shown, three different ids', () => {
		expect(unseenPresets('roundness', ['square', 'medium', 'very-round'])).toEqual(['slight', 'round']);
		const three = othersOf('roundness', ['square', 'medium', 'very-round'])!;
		expect(three.map((option) => option.id)).toEqual(['slight', 'round', 'square']);
		expect(three.map((option) => option.label)).toEqual(['A', 'B', 'C']);
		for (const option of three) expect(option.reason).toBeTruthy();
		expect(othersOf('surface', ['flat', 'soft', 'bold'])).toBeUndefined();
		const fonts = othersOf('fonts', ['minimal', 'product'])!;
		expect(fonts.map((option) => option.id)).not.toContain('minimal');
		expect(new Set(fonts.map((option) => option.id)).size).toBe(3);
		expect(othersOf('colors', [])).toBeUndefined();
	});
});
