import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import { checkCopy, copyReport } from './copy.ts';

// The copy check against Halde's voice: Wry, Plain, Unhurried ("No exclamation marks, no
// urgency."), Honest; samples that speak to "you" without "we".

const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const texts = (text: string, stated: string[] = [], kind?: Parameters<typeof checkCopy>[3]) => checkCopy(text, draft, stated, kind).map((issue) => issue.text);

describe('check_copy', () => {
	it('passes copy in the voice', () => {
		expect(texts('Rent the drill for the weekend. Send it back when the shelf is up.')).toEqual([]);
		expect(texts('Borrow properly', [], 'button')).toEqual([]);
		expect(copyReport([], true)).toBe('Nothing off voice found.');
	});

	it('says which trait the copy breaks', () => {
		const found = texts('Order now and get your drill before the weekend! It is the best deal!');
		expect(found.some((text) => text.startsWith('Breaks the trait "Unhurried" (calm, without exclamation marks): it has 2 exclamation marks.'))).toBe(true);
		expect(found.some((text) => text.includes('Breaks the trait "Unhurried" (unhurried, without pressure to act)'))).toBe(true);
		// The exclamation marks are said once, by the trait, not again as "the samples never use one".
		expect(found.filter((text) => /exclamation/.test(text))).toHaveLength(1);
	});

	it('holds the guidelines’ words', () => {
		const [first] = checkCopy('Our artisanal drills, delivered.', draft, ['We never say artisanal.']);
		expect(first).toEqual({ severity: 'must', text: 'Says "artisanal", which the brand\'s guidelines rule out: "We never say artisanal."' });
	});

	it('measures against the samples', () => {
		const long = 'You can rent a drill and a saw and a sander and a ladder and a set of clamps and a level and a stud finder and a toolbox for the whole of the weekend and the week after that too.';
		expect(texts(long).some((text) => /^A sentence of \d+ words \("You can rent/.test(text))).toBe(true);
		expect(texts('We make tools for you.').some((text) => text.startsWith('Speaks as "we"'))).toBe(true);
		expect(texts('Borrow Every Tool Today', [], 'button').some((text) => text.includes('Title Case'))).toBe(true);
		expect(texts('Get Started', [], 'button')).toEqual(['The button is in Title Case; the voice writes buttons in sentence case ("Borrow properly").']);
		expect(texts('We are excited to announce our revolutionary drill.').at(-1)).toMatch(/^"excited to announce", "revolutionary" say nothing/);
		expect(texts('Start renting the right tools for every job today', [], 'button')[0]).toBe(
			'A button of 9 words ("Start renting the right tools for every job today"); keep it to one to three.'
		);
		// Three labels sent in one call, one to a line, are three buttons.
		expect(texts('Choose Bench\nBorrow properly\nChoose crew', [], 'button').filter((text) => text.startsWith('A button'))).toEqual([]);
	});

	it('finds placeholders and empty words', () => {
		expect(texts('Lorem ipsum dolor sit amet.')[0]).toMatch(/^"Lorem ipsum" is placeholder text/);
		expect(texts('Unlock seamless tool rental for your home.').at(-1)).toBe('"unlock", "seamless" say nothing about this brand: say what it actually does, in its own words.');
	});

	it('says what was checked when there is no voice yet', () => {
		const open = { ...draft, chosen: { ...draft.chosen, voice: undefined } };
		expect(checkCopy('Hurry!', open, [])).toEqual([]);
		expect(copyReport([], false)).toContain('The tone of voice is not decided yet');
	});

	it('does not throw on odd input', () => {
		for (const text of ['', '!!!', '\u0000', '🙂'.repeat(1000), 'a'.repeat(60_000), '。。。漢字のテキスト！']) expect(() => checkCopy(text, draft, ['never say ""'])).not.toThrow();
	});
});
