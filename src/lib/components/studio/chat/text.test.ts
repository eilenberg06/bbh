import { describe, expect, it } from 'vitest';
import { blocks, plain, runs, spoken } from './text.ts';

describe('blocks', () => {
	it('cuts a reply into paragraphs and lists, as text', () => {
		const reply = 'Here are the options:\n\n- **A** is calm\n- B is `bold`\n\n1. First\n2. Second\nAfter.';
		expect(blocks(reply)).toEqual([
			{ kind: 'paragraph', runs: [{ text: 'Here are the options:' }] },
			{
				kind: 'list',
				ordered: false,
				items: [
					[{ text: 'A', bold: true }, { text: ' is calm' }],
					[{ text: 'B is ' }, { text: 'bold', code: true }]
				]
			},
			{ kind: 'list', ordered: true, items: [[{ text: 'First' }], [{ text: 'Second' }]] },
			{ kind: 'paragraph', runs: [{ text: 'After.' }] }
		]);
	});

	it('keeps HTML as words and leaves an unclosed mark mid-stream alone', () => {
		expect(blocks('<img src=x onerror=alert(1)>')).toEqual([{ kind: 'paragraph', runs: [{ text: '<img src=x onerror=alert(1)>' }] }]);
		expect(runs('Picked **opt')).toEqual([{ text: 'Picked **opt' }]);
		expect(blocks('')).toEqual([]);
		expect(blocks('## Next\nline one\nline two')).toEqual([
			{ kind: 'paragraph', runs: [{ text: 'Next', bold: true }] },
			{ kind: 'paragraph', runs: [{ text: 'line one\nline two' }] }
		]);
	});
});

describe('spoken', () => {
	it('says the first sentence, and a second only while both stay short', () => {
		expect(spoken('Done. Typography is set.')).toBe('Done. Typography is set.');
		const long = 'I picked option B for typography because it fits your calm values. ' + 'More detail follows here. '.repeat(10);
		expect(spoken(long)).toBe('I picked option B for typography because it fits your calm values. More detail follows here.');
		expect(spoken('One. Two. Three.')).toBe('One. Two.');
	});

	it('takes marks and links out', () => {
		expect(plain('**Fonts** are set: see https://x.test/brand and [the page](https://x.test).')).toBe(
			'Fonts are set: see the link on screen and the page.'
		);
		expect(spoken('- one\n- two')).toBe('one two');
		expect(spoken('')).toBe('');
	});

	it('cuts a very long first sentence at a word', () => {
		const said = spoken('word '.repeat(100));
		expect(said.length).toBeLessThanOrEqual(141);
		expect(said.endsWith('word.')).toBe(true);
	});
});
