import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Source } from '#lib/intake.ts';
import { clip, firstSentence, joined, KNOWN_TOOLS, phraseOf, toolLine, viewOfReply, viewOfTool, answeredLine } from './tool-lines.ts';

const source = { id: 's1', kind: 'website', name: 'lumenandrye.com', addedAt: '', status: 'read' } as Source;
const finding = { id: 'contrast:muted', title: 'Muted text is too faint on the card' } as Finding;

describe('toolLine', () => {
	it('says a pick in words, by its state', () => {
		const call = { name: 'choose', input: { step: 'fonts', label: 'b' } };
		expect(toolLine(call)).toEqual({ text: 'Picking option B for typography', state: 'running' });
		expect(toolLine({ ...call, text: 'Recorded.', isError: false })).toEqual({ text: 'Picked option B for typography', state: 'done' });
		expect(toolLine({ ...call, text: 'Nothing is on the table for fonts. Propose first.', isError: true })).toEqual({
			text: 'Could not pick option B for typography',
			state: 'failed',
			reason: 'Nothing is on the table for fonts.'
		});
	});

	it('names sources and findings the studio knows', () => {
		const known = { sources: [source], findings: [finding] };
		expect(phraseOf({ name: 'remove_source', input: { id: 's1' } }, known).done).toBe('Removed “lumenandrye.com”');
		expect(phraseOf({ name: 'apply_fix', input: { finding: 'contrast:muted', label: 'A' } }, known).done).toBe(
			'Applied way out A for “Muted text is too faint on the card”'
		);
		expect(phraseOf({ name: 'accept_finding', input: { finding: 'gone' } }, known).done).toBe('Accepted a finding as it is');
	});

	it('describes what is added and proposed', () => {
		expect(phraseOf({ name: 'add_source', input: { kind: 'website', url: 'https://www.example.com/about' } }).done).toBe(
			'Added the website example.com'
		);
		expect(phraseOf({ name: 'add_source', input: { kind: 'logo', file: { name: 'logo.svg', base64: 'x' } } }).doing).toBe(
			'Adding the file “logo.svg”'
		);
		expect(phraseOf({ name: 'propose_colors', input: { options: [{}, {}, {}] } }).done).toBe('Put three colour palettes on the table');
		expect(phraseOf({ name: 'set_strategy', input: { purpose: 'x', audience: 'y', competitors: [] } }).done).toBe(
			'Wrote down the purpose, audience and competitors'
		);
		expect(phraseOf({ name: 'start_brand', input: { name: 'Halde', idea: 'x', replace: true } }).done).toBe('Started over with “Halde”');
		expect(phraseOf({ name: 'adopt_brand', input: { redo: ['fonts', 'colors'] } }).done).toBe('Read typography and colour from the material again');
		expect(phraseOf({ name: 'adopt_brand', input: {} }).done).toBe('Took what was read into the brand');
		expect(phraseOf({ name: 'animate_logo', input: { logo: 2, options: [{ label: 'A' }, { label: 'C' }] } }).doing).toBe(
			'Animating logo 2 (options A and C)'
		);
		expect(phraseOf({ name: 'approve_animation', input: { logo: 2, label: 'B' } }).done).toBe('Approved animation B of logo 2');
		expect(phraseOf({ name: 'approve_animation', input: {} }).done).toBe('Approved the animation');
	});

	it('cuts long words from the model to one line', () => {
		const line = phraseOf({ name: 'draw_logo', input: { subject: 'a fox sitting on a hill at dawn with a long tail curled around its feet', stylised: false } }).doing;
		expect(line.startsWith('Drawing a logo: a fox sitting')).toBe(true);
		expect(line.endsWith('…')).toBe(true);
		expect(line.length).toBeLessThan(70);
	});

	it('falls back to plain words for a tool it does not know, never JSON', () => {
		expect(toolLine({ name: 'make_coffee_now', input: { strength: 9 } }).text).toBe('Working: make coffee now');
		expect(toolLine({ name: 'make_coffee_now', input: {}, text: 'ok', isError: false }).text).toBe('Done: make coffee now');
		// A name that collides with an object's own properties is not a phrase.
		expect(toolLine({ name: 'constructor', input: {} }).text).toBe('Working: constructor');
	});

	it('survives input of the wrong shape', () => {
		expect(toolLine({ name: 'set_values', input: { values: 'Care' } }).text).toBe('Recording the values');
		expect(toolLine({ name: 'choose', input: null as never }).text).toBe('Picking an option for it');
	});

	it('has words for every tool of the shared list', async () => {
		const { tools } = await import('#lib/server/tools.ts');
		const missing = tools.map((tool) => tool.name).filter((name) => !KNOWN_TOOLS.includes(name));
		expect(missing).toEqual([]);
		// Loading the whole tool list takes longer than the default five seconds on a busy machine.
	}, 60_000);
});

describe('helpers', () => {
	it('joins and clips', () => {
		expect(joined(['a'])).toBe('a');
		expect(joined(['a', 'b', 'c'])).toBe('a, b and c');
		expect(clip('short')).toBe('short');
		expect(clip('one two three four five six', 15)).toBe('one two three…');
		expect(firstSentence('First one. Second.')).toBe('First one.');
		expect(firstSentence('No end')).toBe('No end');
	});
});

describe('where a result is on screen', () => {
	const done = (name: string, isError = false) => ({ name, input: {}, text: 'ok', isError });

	it('names the panel of options, logos, pictures and the review, and nothing for the rest', () => {
		expect(viewOfTool(done('propose_colors'))).toBe('colors');
		expect(viewOfTool(done('propose_values'))).toBe('values');
		expect(viewOfTool(done('draw_logo'))).toBe('logo');
		expect(viewOfTool(done('generate_pictures'))).toBe('imagery');
		expect(viewOfTool(done('review_brand'))).toBe('review');
		expect(viewOfTool(done('get_brand'))).toBeUndefined();
		expect(viewOfTool(done('propose_colors', true))).toBeUndefined();
		expect(viewOfTool({ name: 'propose_colors', text: undefined })).toBeUndefined();
	});

	it('follows the last call of a reply that has a place', () => {
		expect(viewOfReply([done('review_brand'), done('propose_fonts'), done('get_brand')])).toBe('fonts');
		expect(viewOfReply([done('get_brand')])).toBeUndefined();
		expect(viewOfReply()).toBeUndefined();
	});
});

describe('what came of a card', () => {
	it('is said from the tool and its input, never from its reply', () => {
		const choose = { tool: 'choose', input: { step: 'colors', label: 'a' }, outcome: 'Recorded for colors: option A, Sunny tangerine (anchor #FF821C).' };
		expect(answeredLine({ ...choose, state: 'done' })).toBe('Picked option A for colour.');
		expect(answeredLine({ ...choose, state: 'failed' })).toBe('Could not pick option A for colour.');
		expect(answeredLine({ ...choose, state: 'declined' })).toBe('Not done: you said no.');
		expect(answeredLine({ tool: 'set_values', input: { values: [] }, state: 'done' })).toBe('Recorded the values.');
	});
});
