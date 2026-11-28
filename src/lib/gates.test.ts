import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from './audit.ts';
import type { Draft } from './brand.ts';
import { completeness, currentGate, gateStates, isComplete } from './gates.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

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

describe('gates', () => {
	it('passes every gate for a finished brand without findings', () => {
		const states = gateStates(fresh(), [], []);
		expect(isComplete(states)).toBe(true);
		expect(completeness(fresh(), [], [])).toBe(100);
	});

	it('stops at the gate whose area has an open blocker, and at no later one', () => {
		const states = gateStates(fresh(), [blocker], []);
		expect(currentGate(states)?.gate.id).toBe('look');
		expect(states.find((state) => state.gate.id === 'expression')?.reached).toBe(false);
	});

	it('lets an accepted finding through', () => {
		expect(isComplete(gateStates(fresh(), [{ ...blocker, accepted: true }], []))).toBe(true);
	});

	it('asks for the strategy first when it is missing', () => {
		const draft = fresh();
		draft.strategy = {};
		expect(currentGate(gateStates(draft, [], []))?.gate.id).toBe('foundation');
	});
});
