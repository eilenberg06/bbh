import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import { mayGenerate, notMade, subjectsOf } from './pictures.ts';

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
