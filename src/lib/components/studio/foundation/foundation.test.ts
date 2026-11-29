import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft, Value } from '#lib/brand.ts';
import { avoidLine, avoidLines, draftValue } from './suggest.ts';
import {
	checkPick,
	emptyRow,
	follow,
	fromSources,
	hexesIn,
	keepMine,
	keywordsOf,
	laterDecided,
	readStrategyNote,
	rowProblems,
	sameCompetitors,
	sameRows,
	sameText,
	sectionInput,
	lengthNote,
	sectionProblem,
	splitWords,
	startRows,
	strategyFindings,
	takeTheirs,
	toRow,
	valueFindings,
	valuesBlocked
} from './foundation.ts';

/** Tests for the pure part of the Strategy and Values panels. */

const draft = (patch: Partial<Draft> = {}): Draft => ({
	name: 'Lumen & Rye',
	idea: 'A bakery.',
	material: '',
	createdAt: '2026-11-28T10:00:00.000Z',
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: [],
	...patch
});

const value = (name: string, keywords = ['slow', 'calm', 'warm']): Value => ({ value: name, meaning: `${name} means something here.`, keywords });

const finding = (id: string, area: Finding['area'], title = 'A remark'): Finding => ({
	id,
	rule: id.split(':')[0],
	area,
	kind: 'unclear',
	severity: 'should',
	title,
	detail: 'Detail.',
	fix: 'Fix.'
});

describe('readStrategyNote', () => {
	// The note exactly as `strategyReading` in adopt/words/check.ts writes it.
	const note =
		'Stated in the material: purpose, mission, audience and competitors. Read between the lines, to confirm: vision, positioning and personality. For example purpose: "Mara and Jonas opened Lumen & Rye in 2021 because the bread had disappeared."; mission: "We bake four loaves."; audience: "Our regulars are people from the street."';

	it('says which sections were stated and which were read between the lines', () => {
		const reading = readStrategyNote(note);
		expect(reading.understood).toBe(true);
		expect(reading.basis).toEqual({
			purpose: 'stated',
			mission: 'stated',
			audience: 'stated',
			competitors: 'stated',
			vision: 'implied',
			positioning: 'implied',
			personality: 'implied'
		});
	});

	it('picks up the quotes given as proof', () => {
		const reading = readStrategyNote(note);
		expect(reading.quotes.mission).toBe('We bake four loaves.');
		expect(reading.quotes.purpose).toContain('Mara and Jonas');
		expect(reading.quotes.vision).toBeUndefined();
	});

	it('knows the open and the unbacked sections', () => {
		const reading = readStrategyNote(
			'Stated in the material: mission. Not answered by the material: purpose, vision and audience. Left out because no line of the material backs it: positioning.'
		);
		expect(reading.basis).toEqual({ mission: 'stated', purpose: 'open', vision: 'open', audience: 'open', positioning: 'unbacked' });
	});

	it('does not pretend to understand a note in another shape', () => {
		expect(readStrategyNote('Read from the guideline page.')).toEqual({ basis: {}, quotes: {}, understood: false });
		expect(readStrategyNote(undefined).understood).toBe(false);
	});
});

describe('follow', () => {
	it('follows the server while nothing was typed', () => {
		const held = follow(undefined, 'old', sameText);
		expect(follow(held, 'new', sameText)).toEqual({ base: 'new', value: 'new' });
	});

	it('keeps what the person typed when the state refreshes', () => {
		const held = { base: 'old', value: 'mine' };
		expect(follow(held, 'old', sameText)).toBe(held);
	});

	it('offers the server version beside the edit when it changed elsewhere', () => {
		const held = follow({ base: 'old', value: 'mine' }, 'theirs', sameText);
		expect(held).toEqual({ base: 'old', value: 'mine', theirs: 'theirs' });
		expect(takeTheirs(held)).toEqual({ base: 'theirs', value: 'theirs' });
		expect(keepMine(held)).toEqual({ base: 'theirs', value: 'mine' });
	});

	it('settles when the server reaches what was typed (a save, give or take spaces)', () => {
		expect(follow({ base: 'old', value: 'mine  ' }, 'mine', sameText)).toEqual({ base: 'mine', value: 'mine' });
	});

	it('copies the server value, so editing never changes it', () => {
		const server = [{ name: 'Sironi', colors: 'black', note: '' }];
		const held = follow(undefined, server, sameCompetitors);
		held.value[0].name = 'Changed';
		expect(server[0].name).toBe('Sironi');
	});
});

describe('sections', () => {
	it('sends only the section, tidied', () => {
		expect(sectionInput('purpose', '  Bread again.  ')).toEqual({ purpose: 'Bread again.' });
		expect(sectionInput('personality', [' warm ', '', 'dry'])).toEqual({ personality: ['warm', 'dry'] });
		expect(
			sectionInput('competitors', [
				{ name: ' Sironi ', colors: ' black ', note: '' },
				{ name: '', colors: '', note: '' }
			])
		).toEqual({ competitors: [{ name: 'Sironi', colors: 'black', note: '' }] });
	});

	it('refuses what set_strategy would skip or drop', () => {
		expect(sectionProblem('vision', '   ')).toMatch(/Write an answer/);
		expect(sectionProblem('personality', [])).toMatch(/at least one/);
		expect(sectionProblem('competitors', [{ name: '', colors: 'red', note: '' }])).toBe('One row has no name.');
		expect(sectionProblem('competitors', [{ name: '', colors: '', note: '' }])).toMatch(/at least one/);
		expect(
			sectionProblem('competitors', [
				{ name: 'Sironi', colors: '', note: '' },
				{ name: 'sironi ', colors: '', note: '' }
			])
		).toMatch(/twice/);
		expect(sectionProblem('competitors', [{ name: 'Sironi', colors: '', note: '' }])).toBeUndefined();
	});

	it('counts a nameless row as an edit, so a refresh does not wipe it', () => {
		expect(sameCompetitors([], [{ name: '', colors: 'red', note: '' }])).toBe(false);
		expect(sameCompetitors([], [{ name: '', colors: ' ', note: '' }])).toBe(true);
	});

	it('splits words and finds hex colours', () => {
		expect(splitWords('warm, direct; curious\nplain')).toEqual(['warm', 'direct', 'curious', 'plain']);
		expect(hexesIn('gold #D4AF37 and black #000, again #d4af37, not #12345')).toEqual(['#d4af37', '#000']);
	});

	it('names the sources', () => {
		const sources = [
			{ id: 's1', name: 'leaflet.txt' },
			{ id: 's2', name: 'lumen-rye.de' }
		];
		expect(fromSources(['s1', 's2', 'gone'], sources)).toBe('from leaflet.txt and lumen-rye.de');
		expect(fromSources([], sources)).toBe('');
	});

	it('puts each finding beside its section', () => {
		const { by, other } = strategyFindings([
			finding('strategy-thin:vision', 'strategy'),
			finding('strategy-same:mission-positioning', 'strategy'),
			finding('competitors-colors', 'strategy'),
			finding('strategy-missing', 'strategy'),
			finding('captured-unsure:strategy', 'strategy'),
			finding('brand-name:tagline', 'strategy'),
			{ ...finding('strategy-thin:purpose', 'strategy'), accepted: true },
			finding('values-count', 'values')
		]);
		expect(Object.keys(by).sort()).toEqual(['competitors', 'mission', 'positioning', 'vision']);
		expect(other.map((entry) => entry.id)).toEqual(['brand-name:tagline']);
	});
});

describe('values', () => {
	it('starts from the candidates, none picked', () => {
		const rows = startRows(draft({ candidates: [value('Patience'), value('Craft')] }), false);
		expect(rows.map((row) => [row.value, row.picked])).toEqual([
			['Patience', false],
			['Craft', false]
		]);
	});

	it('starts a change from the decided values, picked, then the other candidates', () => {
		const rows = startRows(draft({ chosen: { values: [value('Patience')] }, candidates: [value('patience'), value('Craft')] }), true);
		expect(rows.map((row) => [row.value, row.picked])).toEqual([
			['Patience', true],
			['Craft', false]
		]);
	});

	it('says what a value still needs', () => {
		expect(rowProblems(emptyRow())).toEqual(['a name', 'a meaning', 'three to five keywords']);
		expect(rowProblems(toRow(value('Craft', ['handmade']), true))).toEqual(['2 more keywords (three to five)']);
		expect(rowProblems(toRow(value('Craft', ['a', 'b', 'c', 'd', 'e', 'f']), true))).toEqual(['1 keyword fewer (three to five)']);
		expect(rowProblems(toRow(value('Craft'), true))).toEqual([]);
	});

	it('reads keywords typed as a line, without doubles', () => {
		expect(keywordsOf('slow, Slow, calm ·warm,')).toEqual(['slow', 'calm', 'warm']);
	});

	it('allows approving only five or six complete values', () => {
		const five = ['A', 'B', 'C', 'D', 'E'].map((name) => toRow(value(name), true));
		expect(checkPick(five.slice(0, 4))).toMatchObject({ ready: false, why: 'Pick 1 more value: a brand keeps five or six.' });
		expect(checkPick(five)).toMatchObject({ ready: true, why: '' });
		expect(checkPick([...five, toRow(value('F'), true), toRow(value('G'), true)]).why).toMatch(/Leave out 1 value/);
		expect(checkPick([...five, toRow(value('Unpicked'), false)]).picked).toHaveLength(5);

		const thin = [...five.slice(0, 4), toRow(value('E', ['one']), true)];
		expect(checkPick(thin)).toMatchObject({ ready: false, incomplete: [thin[4].id] });

		const twice = [...five.slice(0, 4), toRow(value(' a '), true)];
		expect(checkPick(twice)).toMatchObject({ ready: false, twice: [twice[4].id], why: '"a" is picked twice.' });
	});

	it('sees a tick as an edit, but not a new row left empty', () => {
		const rows = [toRow(value('A'), false)];
		expect(sameRows(rows, [{ ...rows[0], picked: true }])).toBe(false);
		expect(sameRows(rows, [...rows, emptyRow()])).toBe(true);
	});

	it('names the later decisions a change puts in question', () => {
		expect(laterDecided(draft({ chosen: { values: [], roundness: { id: 'r', title: 'R', note: '', radius: '0' } } }))).toEqual(['roundness']);
	});

	it('mirrors the order check of set_values', () => {
		expect(valuesBlocked(draft({ strategy: { purpose: 'x' } }))).toMatch(/^The strategy comes first: mission, vision/);
		expect(valuesBlocked(draft({ path: 'existing' }))).toBeUndefined();
	});

	it('puts a remark beside the value it names', () => {
		const { byValue, other } = valueFindings([
			finding('values-generic:quality', 'values', '"Quality" is a value every company claims'),
			finding('values-count', 'values'),
			finding('captured-unsure:values', 'values')
		]);
		expect([...byValue.keys()]).toEqual(['quality']);
		expect(other.map((entry) => entry.id)).toEqual(['values-count']);
	});
});

describe('long sections', () => {
	const words = (n: number) => Array.from({ length: n }, () => 'bread').join(' ');
	it('lets a short answer through without a word', () => {
		expect(lengthNote('We bake rye every morning.')).toBeUndefined();
		expect(sectionProblem('purpose', 'We bake rye every morning.')).toBeUndefined();
	});
	it('says when an answer gets long, but still saves it', () => {
		expect(lengthNote(words(80))).toMatch(/^80 words, long/);
		expect(sectionProblem('purpose', words(80))).toBeUndefined();
	});
	it('does not save a pasted document', () => {
		expect(lengthNote(words(1000))).toMatch(/too long to save/);
		expect(sectionProblem('mission', words(1000))).toMatch(/^That is 1000 words/);
	});
});

describe('drafts written by the model', () => {
	const text = { angle: 'The plain one', text: '  A city where a drill\nlasts thirty years.  ' };
	const rows = {
		angle: 'Direct rivals',
		rows: [
			{ name: 'Hilti Fleet', colors: 'signal red #D2051E', note: 'enterprise' },
			{ name: ' Kurts Toolbox ', colors: 'unknown', note: '' }
		]
	};
	const words = { angle: 'Workshop voice', words: ['dry', ' exact ', ''] };

	it('turns a draft into the value its card holds', () => {
		expect(draftValue(text)).toBe(text.text);
		expect(draftValue(rows)).toEqual(rows.rows);
		// A copy, so editing the card never changes the draft still on screen.
		expect(draftValue(rows)).not.toBe(rows.rows);
		expect(draftValue(words)).toEqual(words.words);
		expect(draftValue(words)).not.toBe(words.words);
	});

	it('writes a draft as one line for the list of drafts to avoid', () => {
		expect(avoidLine(text)).toBe('A city where a drill lasts thirty years.');
		expect(avoidLine(rows)).toBe('Hilti Fleet, Kurts Toolbox');
		expect(avoidLine(words)).toBe('dry, exact');
	});

	it('collects every draft shown so far once', () => {
		const first = avoidLines([], { kind: 'personality', options: [words, { angle: 'Other', words: ['patient'] }] });
		expect(first).toEqual(['dry, exact', 'patient']);
		expect(avoidLines(first, { kind: 'personality', options: [words, { angle: 'Empty', words: [] }] })).toEqual(first);
		expect(avoidLines(first, null)).toEqual(first);
	});
});
