// Where the studio says the work is: once everything is decided, a decision marked for a second
// look comes before Finish, as the "Next:" line says.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '#lib/brand.ts';

vi.mock('$app/env/private', () => ({
	GEMINI_API_KEY: undefined,
	ANTHROPIC_API_KEY: undefined,
	GEMINI_MODEL: undefined,
	GRADIUM_API_KEY: undefined,
	ESPRESSO_API_KEY: undefined,
	MCP_KEY: undefined,
	DATA_DIR: undefined
}));

const { nextOf } = await import('./state.ts');
const finished = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

describe('nextOf', () => {
	it('is done for a finished brand, and the first step marked for a second look when there is one', () => {
		expect(nextOf({ ...finished, stale: [] })).toBe('done');
		expect(nextOf({ ...finished, stale: ['voice', 'imagery'] })).toBe('voice');
	});

	it('is the next undecided step before anything marked for a second look', () => {
		expect(nextOf({ ...finished, chosen: { ...finished.chosen, logo: undefined }, stale: ['voice'] })).toBe('logo');
	});
});
