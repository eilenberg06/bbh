// What a caller is told when a tool's input does not fit: every field named, with what it takes.
import { describe, expect, it } from 'vitest';
import { inputError, inputProblems, plainValidator } from './input.ts';
import { object } from './tool.ts';
import { tools } from './tools.ts';

const tool = (name: string) => tools.find((entry) => entry.name === name)!.input_schema;

describe('inputProblems', () => {
	it('names what is missing and what is not taken, with what is', () => {
		expect(inputProblems(tool('draw_logo'), { zzz: 1 })).toEqual([
			'Missing: name, subject, stylised.',
			'zzz is not taken here; this tool takes name, subject, stylised.'
		]);
		expect(inputProblems(tool('get_brand'), { x: 1 })).toEqual(['x is not taken here; this tool takes no input at all.']);
	});

	it('says which values an enum allows and what came instead', () => {
		const [problem] = inputProblems(tool('choose'), { step: 'font', label: 'A' });
		expect(problem).toBe('step must be one of "fonts", "colors", "roundness", "surface", "motion", "voice", "imagery", not "font".');
	});

	it('names a wrong type in plain words, down into lists', () => {
		expect(inputProblems(tool('choose_logo'), { logo: '2' })).toEqual(['logo must be a whole number, not "2".']);
		const problems = inputProblems(tool('propose_fonts'), { options: [{ label: 'A', id: 'x', reason: 'r' }, { label: 'B' }] });
		expect(problems).toEqual(['Missing: options[1].id, options[1].reason.']);
	});

	it('accepts a call that fits, optional fields left out', () => {
		expect(inputProblems(tool('get_preview'), { page: 'brand' })).toEqual([]);
		expect(inputProblems(object({ n: { type: 'integer', minimum: 1, maximum: 3 } }), { n: 4 })).toEqual(['n must be at most 3.']);
	});

	it('ends with what to do, and works as the SDK validator', () => {
		expect(inputError(['Missing: step.'])).toBe('Missing: step. Nothing was done: call the tool again with the input fixed.');
		const check = plainValidator.getValidator(tool('keep'));
		expect(check({ step: 'fonts' })).toMatchObject({ valid: true });
		expect(check({})).toMatchObject({ valid: false, errorMessage: expect.stringContaining('Missing: step.') });
	});
});
