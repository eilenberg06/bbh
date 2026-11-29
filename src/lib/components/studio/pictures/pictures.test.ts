import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import { PROMISE, inPlace, madeAgain, mayGenerate, notMade, subjectsOf } from './pictures.ts';

const halde = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

describe('the studio part for pictures', () => {
	it('offers generating to a fresh brand with its imagery decided, and never to one that exists', () => {
		expect(mayGenerate(halde())).toBe(true);
		expect(mayGenerate({ ...halde(), path: 'existing' })).toBe(false);
		const open = halde();
		delete open.chosen.imagery;
		expect(mayGenerate(open)).toBe(false);
	});

	it('reads subjects one per line and the pictures that were not made', () => {
		expect(subjectsOf('- a drill\n\n  a saw  \n')).toEqual(['a drill', 'a saw']);
		expect(notMade('Made 1 of 2 pictures:\n1. Made: image-1, "A"\n2. Not made ("a saw"): Gemini declined.\nNext: x')).toBe('"a saw" was not made: Gemini declined.');
		expect(notMade('Made 2 pictures:\n1. Made: a\n2. Made: b')).toBeNull();
	});
});

describe('a picture made again', () => {
	it('finds the new picture in the reply', () => {
		const reply = 'Made again, in place of image-d862cef3:\nMade: image-ca8c23ab, "Halde rents…", http://x/b/demo/sources/image-ca8c23ab/a.jpg\nNext: show the person';
		expect(madeAgain(reply)).toBe('image-ca8c23ab');
		expect(madeAgain('No picture could be made')).toBeUndefined();
	});
	it('stays where the one it replaced stood', () => {
		const items = ['b', 'c', 'new'].map((sourceId) => ({ sourceId }));
		expect(inPlace(items, { new: 0 }).map((item) => item.sourceId)).toEqual(['new', 'b', 'c']);
		expect(inPlace(items, {}).map((item) => item.sourceId)).toEqual(['b', 'c', 'new']);
		expect(inPlace([{ sourceId: 'new' }], { new: 5 }).map((item) => item.sourceId)).toEqual(['new']);
	});
});

describe('what the panel promises', () => {
	it('says what the prompt does, not that there are no people', () => {
		expect(PROMISE).not.toMatch(/no .*real people/i);
		expect(PROMISE).toMatch(/invented/);
		expect(PROMISE).toMatch(/no collage/);
	});
});
