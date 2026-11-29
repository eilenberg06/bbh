import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from './audit.ts';
import type { Draft } from './brand.ts';
import { GATES, SIGN_OFF_MISSING, completeness, currentGate, gateStates, isComplete, readyToSignOff, workLeft } from './gates.ts';
import type { Source } from './intake.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const signed = () => ({ ...fresh(), published: { at: '2026-11-20T10:00:00.000Z' } });

const blocker: Finding = {
	id: 'test',
	rule: 'test',
	area: 'colors',
	kind: 'wrong',
	severity: 'blocker',
	title: 'Text on the brand colour cannot be read',
	detail: '',
	fix: ''
};

const pictures = (severity: Finding['severity']): Finding => ({
	...blocker,
	id: 'imagery-pictures',
	rule: 'imagery-pictures',
	area: 'assets',
	kind: 'missing',
	severity,
	title: 'The imagery is decided, but there is no picture to show it'
});

describe('the list of gates', () => {
	it('collects first, then one gate per decision in the order of the work, the assets and the sign-off', () => {
		expect(GATES.map((gate) => gate.id)).toEqual([
			'collect',
			'strategy',
			'values',
			'fonts',
			'colors',
			'roundness',
			'surface',
			'motion',
			'voice',
			'imagery',
			'logo',
			'assets',
			'signoff'
		]);
	});
});

describe('gates', () => {
	it('holds a finished brand only at the sign-off, and calls it ready', () => {
		const states = gateStates(fresh(), [], []);
		expect(currentGate(states)?.gate.id).toBe('signoff');
		expect(currentGate(states)?.missing).toEqual([SIGN_OFF_MISSING]);
		expect(readyToSignOff(states)).toBe(true);
		expect(isComplete(states)).toBe(false);
		expect(completeness(fresh(), [], [])).toBe(Math.round((12 / 13) * 100));
	});

	it('is complete once signed off, and then no longer ready to sign off', () => {
		const states = gateStates(signed(), [], []);
		expect(isComplete(states)).toBe(true);
		expect(readyToSignOff(states)).toBe(false);
		expect(completeness(signed(), [], [])).toBe(100);
	});

	it('is neither complete nor ready when something breaks after the sign-off', () => {
		const states = gateStates(signed(), [blocker], []);
		expect(isComplete(states)).toBe(false);
		expect(readyToSignOff(states)).toBe(false);
		expect(currentGate(states)?.gate.id).toBe('colors');
	});

	it('stops at the gate whose area has an open blocker, and at no later one', () => {
		const states = gateStates(fresh(), [blocker], []);
		expect(currentGate(states)?.gate.id).toBe('colors');
		expect(states.find((state) => state.gate.id === 'roundness')?.reached).toBe(false);
		expect(readyToSignOff(states)).toBe(false);
	});

	it('lets an accepted finding through', () => {
		expect(readyToSignOff(gateStates(fresh(), [{ ...blocker, accepted: true }], []))).toBe(true);
	});

	it('asks for the strategy first when it is missing', () => {
		const draft = fresh();
		draft.strategy = {};
		const states = gateStates(draft, [], []);
		expect(currentGate(states)?.gate.id).toBe('strategy');
		// The later gates are not reached, but their own work is done.
		expect(states.find((state) => state.gate.id === 'fonts')).toMatchObject({ reached: false, passed: false, missing: [] });
	});

	it('counts in the progress the gates whose own work is done, reached or not', () => {
		const draft = fresh();
		draft.strategy = {};
		// Strategy and the sign-off have something missing; the other eleven do not.
		expect(completeness(draft, [], [])).toBe(Math.round((11 / 13) * 100));
	});

	it('holds at Assets for a missing picture worth fixing, not for a remark', () => {
		expect(currentGate(gateStates(fresh(), [pictures('should')], []))?.gate.id).toBe('assets');
		expect(readyToSignOff(gateStates(fresh(), [pictures('nice')], []))).toBe(true);
		expect(readyToSignOff(gateStates(fresh(), [{ ...pictures('should'), accepted: true }], []))).toBe(true);
	});

	it('holds at Collect while a source is still being read', () => {
		const draft = { ...fresh(), path: 'existing' as const };
		const reading: Source = { id: 's1', kind: 'website', name: 'halde.example', addedAt: '', status: 'reading' };
		const states = gateStates(draft, [], [reading]);
		expect(currentGate(states)?.gate.id).toBe('collect');
		expect(workLeft(states[0])).toEqual(['still reading: halde.example']);
	});
});
