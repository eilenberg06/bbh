import { describe, expect, it } from 'vitest';
import type { BoardLogo } from '#lib/studio.ts';
import {
	logoStatus,
	buildFailure,
	failedLine,
	plainFailure,
	confidenceWord,
	elapsed,
	imported,
	logoNumberIn,
	nextLabel,
	reviewLine,
	shownAttempt,
	subjectProblem,
	verdictOf,
	versioned
} from './describe.ts';

/** Tests for the words and small decisions of the Logo panel. */

const logo = (over: Partial<BoardLogo> = {}): BoardLogo => ({
	n: 1,
	name: 'Halde',
	subject: 'a green cordless drill, side view',
	stylised: false,
	drawn: true,
	url: '/mcp/files/logo-1.svg',
	attempts: [],
	animationIdeas: [],
	animations: [],
	...over
});

describe('verdictOf', () => {
	it('reads a passed review, without the reviewer’s "none"', () => {
		expect(verdictOf({ subject: 's', drawn: true, clean: true, problems: 'none' })).toEqual({ tone: 'clean', title: 'Passed review', detail: '' });
	});
	it('reads problems', () => {
		const verdict = verdictOf({ subject: 's', drawn: true, clean: false, problems: 'the handle is cut off' });
		expect(verdict.tone).toBe('problems');
		expect(verdict.detail).toBe('the handle is cut off');
	});
	it('reads a drawing without a review, with the reason', () => {
		const verdict = verdictOf({ subject: 's', drawn: true, clean: false, problems: 'not reviewed (Could not resolve authentication (method))' });
		expect(verdict).toEqual({ tone: 'unreviewed', title: 'Not reviewed', detail: 'Could not resolve authentication (method)' });
		expect(verdictOf({ subject: 's', drawn: true, clean: false, problems: 'not reviewed' }).detail).toBe('');
	});
	it('reads a redraw that could not be drawn', () => {
		expect(verdictOf({ subject: 's', drawn: false, clean: false, problems: 'could not be drawn (F13 could not draw that)' })).toEqual({
			tone: 'failed',
			title: 'Could not be drawn',
			detail: 'F13 could not draw that'
		});
	});
});

describe('shownAttempt and reviewLine', () => {
	const attempts = [
		{ subject: 'a', drawn: true, clean: false, problems: 'too detailed' },
		{ subject: 'b', drawn: true, clean: false, problems: 'cut off' },
		{ subject: 'c', drawn: false, clean: false, problems: 'could not be drawn (timeout)' }
	];
	it('picks the last drawing that exists', () => {
		expect(shownAttempt(attempts)).toBe(1);
		expect(shownAttempt([])).toBe(-1);
	});
	it('says what the shown drawing’s review was and how often it was drawn', () => {
		const line = reviewLine(logo({ attempts }));
		expect(line.tone).toBe('problems');
		expect(line.detail).toBe('cut off Drawn 2 times; the last drawing is shown.');
	});
	it('says a logo from the material was not drawn here', () => {
		expect(reviewLine(logo()).title).toBe('Taken from the material');
		expect(imported(logo())).toBe(true);
		expect(imported(logo({ drawn: false }))).toBe(false);
		expect(imported(logo({ attempts }))).toBe(false);
	});
});

describe('nextLabel', () => {
	it('starts at A and takes the next free letter after ideas and built options', () => {
		expect(nextLabel(logo())).toBe('A');
		expect(
			nextLabel(
				logo({
					animationIdeas: ['A', 'B', 'C'].map((label) => ({ label, motion: 'm', pitch: 'p' })),
					animations: [{ label: 'D', motion: 'm', built: true, approved: false, url: null }]
				})
			)
		).toBe('E');
		expect(nextLabel(logo({ animationIdeas: [{ label: 'b', motion: 'm', pitch: 'p' }] }))).toBe('A');
	});
	it('goes on after Z', () => {
		const all = Array.from({ length: 26 }, (_, i) => ({ label: String.fromCharCode(65 + i), motion: 'm', pitch: 'p' }));
		expect(nextLabel(logo({ animationIdeas: all }))).toBe('Z1');
	});
});

describe('logoNumberIn and buildFailure', () => {
	it('finds the logo a tool answer names', () => {
		expect(logoNumberIn('Logo 3 is ready: a fox.')).toBe(3);
		expect(logoNumberIn('Logo 12 failed: F13 could not draw that')).toBe(12);
		expect(logoNumberIn('nothing')).toBeUndefined();
		expect(logoNumberIn(null)).toBeUndefined();
	});
	it('finds why one option failed, with brackets inside the reason', () => {
		const text = 'Animation A of logo 1 ready. B failed (Could not resolve (auth)) C failed (timeout)';
		expect(buildFailure(text, 'B')).toBe('Could not resolve (auth)');
		expect(buildFailure(text, 'C')).toBe('timeout');
		expect(buildFailure(text, 'A')).toBeUndefined();
	});
});

describe('subjectProblem', () => {
	it('asks for something to draw', () => {
		expect(subjectProblem('  ')).toMatch(/Say what to draw/);
	});
	it('refuses the word logo, which the drawing model refuses', () => {
		expect(subjectProblem('a logo for a bakery')).toMatch(/Leave out the word/);
		expect(subjectProblem('Logos of bread')).toMatch(/Leave out/);
		expect(subjectProblem('a logotype-free loaf')).toBeUndefined();
	});
	it('keeps it short', () => {
		expect(subjectProblem('x'.repeat(141))).toMatch(/few words/);
		expect(subjectProblem('a round rye loaf, dark brown crust, top view')).toBeUndefined();
	});
});

describe('small words', () => {
	it('says durations', () => {
		expect(elapsed(8.7)).toBe('8 s');
		expect(elapsed(65)).toBe('1 min 5 s');
		expect(elapsed(120)).toBe('2 min');
		expect(elapsed(-3)).toBe('0 s');
	});
	it('marks a version on an address', () => {
		const a = versioned('/mcp/files/logo-1-A.svg', 'sways');
		expect(a).toMatch(/^\/mcp\/files\/logo-1-A\.svg\?v=[0-9a-z]+$/);
		expect(versioned('/mcp/files/logo-1-A.svg', 'sways; then: slower')).not.toBe(a);
		expect(versioned('/x?y=1', 'v')).toMatch(/^\/x\?y=1&v=/);
	});
	it('says how sure a reading is', () => {
		expect(confidenceWord(0.9, 0.7)).toBe('sure');
		expect(confidenceWord(0.5, 0.7)).toBe('not quite sure');
		expect(confidenceWord(0.2, 0.7)).toBe('a guess');
	});
});

describe('logoStatus', () => {
	it('tells a drawing that failed from one still being drawn', () => {
		expect(logoStatus({ drawn: true, url: '/mcp/files/logo-1.svg' })).toEqual({ status: 'drawn' });
		expect(logoStatus({ drawn: false, url: null })).toEqual({ status: 'drawing' });
		expect(logoStatus({ drawn: false, url: null, failed: 'F13 refused the subject' })).toEqual({
			status: 'failed',
			why: 'The drawing service would not draw this subject. Describe one concrete thing instead.'
		});
	});

	it('takes what this page saw fail when the server has not recorded it yet', () => {
		expect(logoStatus({ drawn: false, url: null }, 'timed out')).toEqual({ status: 'failed', why: DOWN });
		expect(logoStatus({ drawn: false, url: null, failed: 'F13 422 unsupported_request' }, 'timed out')).toMatchObject({ why: expect.stringMatching(/would not draw/) });
	});
});

const DOWN = 'The drawing service is not answering right now. Try again later, or draw it as a stylised mark.';

describe('drawings that failed', () => {
	it('says why in plain words, never the raw error of the service', () => {
		expect(plainFailure('F13 502 generation_failed: The picture could not be made. Please try again.')).toBe(DOWN);
		expect(plainFailure('The drawing service is not answering right now; try again later, or draw it as a stylised mark')).toBe(DOWN);
		expect(plainFailure('F13 422 unsupported_request')).toMatch(/would not draw this subject/);
		expect(plainFailure('something odd')).toMatch(/^It could not be drawn/);
		expect(logoStatus({ drawn: false, url: null, failed: 'F13 502 generation_failed: x' })).toEqual({
			status: 'failed',
			why: DOWN
		});
	});

	it('puts every failure in one line', () => {
		expect(failedLine([])).toBe('');
		expect(failedLine([{ failed: 'F13 502 x' }, { failed: 'F13 503 y' }])).toBe(
			`2 drawings did not come out. ${DOWN}`
		);
	});
});
