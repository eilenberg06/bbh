import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { answered, capturedLine, comparesWithCompetitors, kitReason, personLine, competitorColors, fileSlug, materialTexts, ruleParts, storyText, valuesText, voiceBrief, whereFrom, wordLists } from './words.ts';
import { TEXT_ID } from '#lib/existing-fixture.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const existingSources = () => JSON.parse(readFileSync('fixtures/existing/sources.json', 'utf8')) as Source[];

describe('ruleParts', () => {
	it('cuts a rule into what to do and what not to', () => {
		expect(ruleParts('One dry remark per page, never two.')).toEqual({ dos: ['One dry remark per page.'], donts: ['Never two.'] });
		expect(ruleParts('No exclamation marks, no urgency.')).toEqual({ dos: [], donts: ['No exclamation marks.', 'No urgency.'] });
	});

	it('keeps a negation inside a clause as part of what to do', () => {
		expect(ruleParts('Says what a tool cannot do.')).toEqual({ dos: ['Says what a tool cannot do.'], donts: [] });
		expect(ruleParts('The joke never replaces the information.')).toEqual({ dos: ['The joke never replaces the information.'], donts: [] });
	});

	it('keeps a plain list as one rule and reads several sentences', () => {
		expect(ruleParts('Short, warm and direct. Avoid jargon; never shout')).toEqual({
			dos: ['Short, warm and direct.'],
			donts: ['Avoid jargon.', 'Never shout.']
		});
		expect(ruleParts('Talk like a neighbour — not a brochure.')).toEqual({ dos: ['Talk like a neighbour.'], donts: ['Not a brochure.'] });
		expect(ruleParts('')).toEqual({ dos: [], donts: [] });
	});

	it('keeps a rule that only contains "without" as a do', () => {
		expect(ruleParts('Warm without becoming overly familiar.')).toEqual({ dos: ['Warm without becoming overly familiar.'], donts: [] });
		expect(ruleParts('Direct, without fuss.')).toEqual({ dos: ['Direct, without fuss.'], donts: [] });
	});

	it('puts a German rule that forbids under don’t', () => {
		expect(ruleParts('Eine trockene Bemerkung pro Seite, nie zwei.')).toEqual({ dos: ['Eine trockene Bemerkung pro Seite.'], donts: ['Nie zwei.'] });
		expect(ruleParts('Keine Ausrufezeichen, keine Eile.')).toEqual({ dos: [], donts: ['Keine Ausrufezeichen.', 'Keine Eile.'] });
		expect(ruleParts('Nennt Preise klar und verzichtet auf Kleingedrucktes.')).toEqual({ dos: ['Nennt Preise klar.'], donts: ['Verzichtet auf Kleingedrucktes.'] });
		expect(ruleParts('Vermeidet Fachjargon.').donts).toEqual(['Vermeidet Fachjargon.']);
		expect(ruleParts('Niemals laut.').donts).toEqual(['Niemals laut.']);
		expect(ruleParts('Herzlich, ohne zu übertreiben.')).toEqual({ dos: ['Herzlich.'], donts: ['Ohne zu übertreiben.'] });
	});

	it('leaves under do what cannot be told', () => {
		// "ohne" without "zu" is a description, not a ban; "keinesfalls" is not "kein".
		expect(ruleParts('Ruhig, ohne Hektik.').donts).toEqual([]);
		expect(ruleParts('Sagt, was ein Werkzeug nicht kann.').donts).toEqual([]);
	});

	it('cuts at a negation joined on by "and" or "but", as the bakery’s adopted voice writes it', () => {
		expect(ruleParts("Names ingredients, times, and methods plainly and never uses the word 'artisanal'.")).toEqual({
			dos: ['Names ingredients, times, and methods plainly.'],
			donts: ["Never uses the word 'artisanal'."]
		});
		expect(ruleParts('Friendly but not familiar.')).toEqual({ dos: ['Friendly.'], donts: ['Not familiar.'] });
		// "and nothing more" stays whole: it closes the clause, it is no rule of its own.
		expect(ruleParts('Says what it costs and nothing more.')).toEqual({ dos: ['Says what it costs and nothing more.'], donts: [] });
	});
});

describe('wordLists', () => {
	it('finds the words the guideline forbids, with the sentence', () => {
		const lists = wordLists([
			{ text: 'We write like we talk across the counter: warm, short, a little dry. We never say artisanal.', from: 'Brand guidelines' }
		]);
		expect(lists.use).toEqual([]);
		expect(lists.avoid).toEqual([{ word: 'artisanal', quote: 'We never say artisanal.', from: 'Brand guidelines' }]);
	});

	it('reads pairs, lists and quoted words', () => {
		const lists = wordLists([
			{
				text: 'Say loaf, not product. Don’t write “cheap” or “budget”. Avoid words like synergy and disrupt.\nBanned words: premium, world-class\nWe always say neighbours.',
				from: 'notes'
			}
		]);
		expect(lists.use.map((t) => t.word)).toEqual(['loaf', 'neighbours']);
		expect(lists.use[0].instead).toBe('product');
		expect(lists.avoid.map((t) => t.word)).toEqual(['product', 'cheap', 'budget', 'synergy', 'disrupt', 'premium', 'world-class']);
		expect(lists.avoid[0].instead).toBe('loaf');
	});

	it('ignores rules that are about something else, and a negated pair', () => {
		const lists = wordLists([
			{ text: 'Never stretch the logo. Never use red on green. We never say cheap, not even once. Do not call it anything else.', from: 'x' }
		]);
		expect(lists.use).toEqual([]);
		expect(lists.avoid.map((t) => t.word)).toEqual(['cheap']);
	});

	it('finds the one word rule of the existing fixture, on its website’s guideline page, and none in the leaflet', () => {
		const lists = wordLists(materialTexts(null, existingSources()));
		expect(lists.use).toEqual([]);
		expect(lists.avoid).toEqual([{ word: 'artisanal', quote: 'We never say artisanal.', from: 'lumenandrye.example' }]);
		expect(materialTexts(null, existingSources()).map((m) => m.from)).toEqual(['lumenandrye.example', 'About us (leaflet)']);
	});
});

describe('competitorColors', () => {
	it('draws brown, gold and dark grey as people mean them, not as CSS names them', () => {
		expect(competitorColors('brown and white, gold and black').map((c) => c.hex)).toEqual(['#7a4a2a', '#ffffff', '#c9a227', '#000000']);
	});

	it('draws a swatch for every named colour', () => {
		expect(competitorColors('signal red, white')).toEqual([
			{ label: 'signal red', hex: '#ff0000' },
			{ label: 'white', hex: '#ffffff' }
		]);
		expect(competitorColors('orange, dark grey')).toEqual([
			{ label: 'orange', hex: '#ffa500' },
			{ label: 'dark grey', hex: '#4b4b4b' }
		]);
		expect(competitorColors('brown and white')).toHaveLength(2);
	});

	it('takes hex values as written and leaves words without a colour bare', () => {
		expect(competitorColors('#B4472B and a sort of mood')).toEqual([{ label: '#B4472B', hex: '#b4472b' }, { label: 'a sort of mood' }]);
		expect(competitorColors('')).toEqual([]);
	});
});

describe('texts to take away', () => {
	it('writes the story and the values of a finished brand', () => {
		const draft = fresh();
		const story = storyText(draft);
		expect(story).toContain('# Halde: story');
		expect(story).toContain('## Purpose\n\nGood tools should be worked');
		expect(story).toContain('- **Hilti Fleet Management** (signal red, white): Enterprise contracts');
		expect(story).toContain('| Serviced | Every tool leaves the depot');
		expect(valuesText([{ value: 'A|B', meaning: 'x', keywords: ['k'] }])).toContain('| A\\|B | x | k |');
		expect(answered(draft.strategy)).toHaveLength(7);
	});

	it('writes a brief with only what is decided', () => {
		const draft = fresh();
		const brief = voiceBrief(draft, { use: [], avoid: [{ word: 'artisanal', quote: '', from: '' }] });
		expect(brief).toContain('# Writing for Halde');
		expect(brief).toContain('- **Unhurried.** No exclamation marks. No urgency.');
		expect(brief).toContain('- Never use: artisanal');
		const paired = voiceBrief(draft, wordLists([{ text: 'Say borrow, not rent. We never say cheap.', from: 'x' }]));
		expect(paired).toContain('- Say borrow, not rent\n- Never use: cheap');
		expect(brief).toContain('- Button: Borrow properly');
		const bare = voiceBrief({ ...draft, strategy: {}, chosen: {}, idea: '' }, { use: [], avoid: [] });
		expect(bare).not.toContain('## Voice');
		expect(bare).not.toContain('Lines that sound right');
	});

	it('says where a captured decision came from', () => {
		const sources = existingSources();
		expect(whereFrom(undefined, sources)).toBeUndefined();
		expect(whereFrom({ from: 'generated', sources: [], confidence: 1 }, sources)).toBeUndefined();
		expect(whereFrom({ from: 'captured', sources: [TEXT_ID], confidence: 0.9, note: 'the leaflet names three bakeries' }, sources)).toBe(
			'Read from About us (leaflet) (stated outright). The leaflet names three bakeries.'
		);
		expect(whereFrom({ from: 'captured', sources: ['gone'], confidence: 0.4 }, sources)).toBe(
			'Read from the brand’s material (read between the lines, worth confirming).'
		);
	});
});

describe('fileSlug', () => {
	it('spells out German letters and drops other accents', () => {
		expect(fileSlug('Bäckerei Groß & Söhne')).toBe('baeckerei-gross-soehne');
		expect(fileSlug('Café Noël')).toBe('cafe-noel');
		expect(fileSlug('Halde */ <b>')).toBe('halde-b');
		expect(fileSlug('***')).toBe('brand');
	});
});

describe('comparesWithCompetitors', () => {
	it('finds a text that names a competitor or speaks of competitors', () => {
		const draft = fresh();
		expect(comparesWithCompetitors('Breaking apart from Hilti Fleet Management’s signal red.', draft)).toBe(true);
		expect(comparesWithCompetitors('Apart from what every competitor wears.', draft)).toBe(true);
		expect(comparesWithCompetitors('The green of old workshop machines: Long-lived and Thrifty.', draft)).toBe(false);
		expect(comparesWithCompetitors(undefined, draft)).toBe(false);
	});

	it('leaves the competitors out of the public story', () => {
		const draft = fresh();
		expect(storyText(draft)).toContain('## Competitors');
		expect(storyText(draft, true)).not.toContain('Competitors');
		expect(storyText(draft, true)).not.toContain('Hilti');
	});
});

describe('kitReason', () => {
	const draft = { strategy: { competitors: [{ name: 'Afterpay', colors: 'mint', note: '' }] } };

	it('drops sentences that compare with options that are gone', () => {
		expect(kitReason('Warm and steady. More self-assured than option A. Fits Patience.', draft, true)).toBe('Warm and steady. Fits Patience.');
		expect(kitReason('Quieter than A or B.', draft, true)).toBe('');
	});

	it('keeps from the public what speaks to the person or compares with competitors', () => {
		expect(kitReason('It makes your bakery look calm.', draft, false)).toBe('');
		expect(kitReason('You get a calm page.', draft, false)).toBe('');
		expect(kitReason('Spricht wie jemand, der dir kurz den Weg zeigt.', draft, false)).toBe('');
		expect(kitReason('Meine Empfehlung für ruhig, aber nicht lahm.', draft, false)).toBe('');
		expect(kitReason('Breaking apart from Afterpay’s mint.', draft, false)).toBe('');
		expect(kitReason('Breaking apart from Afterpay’s mint.', draft, true)).toBe('Breaking apart from Afterpay’s mint.');
		expect(kitReason('The green of old workshop machines.', draft, false)).toBe('The green of old workshop machines.');
	});
});

describe('whereFrom for the public', () => {
	it('says only where, not how sure or what is open', () => {
		const origin = { from: 'captured' as const, sources: [TEXT_ID], confidence: 0.6, note: 'Not answered by the material: vision.' };
		const team = whereFrom(origin, existingSources())!;
		expect(team).toContain('worth confirming');
		const everyone = whereFrom(origin, existingSources(), false)!;
		expect(everyone).toMatch(/^Read from .+\.$/);
		expect(everyone).not.toContain('confirming');
		expect(everyone).not.toContain('vision');
	});
});

describe('capturedLine', () => {
	const origin = { note: "The model's reading of the material said nothing about its pictures", confidence: 0.5 };

	it('tells the public only where a reading came from', () => {
		expect(capturedLine(['acme.com'], origin, { team: false, published: true })).toBe('Read from acme.com.');
		expect(capturedLine([], origin, { team: false, published: true })).toBe('Read from the brand’s own material.');
	});

	it('marks an unsure reading for the team while the brand is a draft, not after sign-off', () => {
		expect(capturedLine(['acme.com'], origin, { team: true, published: false })).toContain('Not certain yet');
		const signed = capturedLine(['acme.com'], origin, { team: true, published: true });
		expect(signed).not.toContain('Not certain');
		expect(signed).toContain('said nothing about its pictures.');
	});

	it('keeps the team’s note from the public', () => {
		expect(personLine('Agreed in the call on Monday', false)).toBe('Set by the brand team.');
		expect(personLine('Agreed in the call on Monday', true)).toBe('Set by the brand team: Agreed in the call on Monday');
	});
});
