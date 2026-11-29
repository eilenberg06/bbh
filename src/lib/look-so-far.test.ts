// The look a page wears while a brand is being worked out (`look-so-far.ts`): decided, then read, then default.
import { describe, expect, it } from 'vitest';
import type { Draft } from './brand.ts';
import { lookSoFar, visualOpen } from './look-so-far.ts';
import { FONT_SYSTEMS, MOTIONS, ROUNDNESS, SURFACES } from './presets.ts';
import { DEFAULT_LOOK, NEUTRAL_PALETTE, lookOf } from './theme.ts';

const draft = (chosen: Draft['chosen'] = {}): Draft => ({
	name: 'Test',
	idea: '',
	material: '',
	createdAt: '',
	strategy: {},
	candidates: [],
	options: {},
	chosen,
	reasons: {},
	stale: []
});

const read = { fonts: FONT_SYSTEMS[4], roundness: ROUNDNESS[0], motion: MOTIONS[0] };

describe('lookSoFar', () => {
	it('is the default look with nothing decided and nothing read', () => {
		expect(lookSoFar(null)).toEqual(DEFAULT_LOOK);
		expect(lookSoFar(undefined, undefined)).toEqual(DEFAULT_LOOK);
		expect(lookSoFar(draft(), null)).toEqual(DEFAULT_LOOK);
	});

	it('wears what was read where nothing is decided, also without a brand', () => {
		const look = lookSoFar(null, read);
		expect(look.fonts).toBe(FONT_SYSTEMS[4]);
		expect(look.roundness).toBe(ROUNDNESS[0]);
		expect(look.motion).toBe(MOTIONS[0]);
		expect(look.colors).toBe(NEUTRAL_PALETTE);
		expect(look.surface).toBe(DEFAULT_LOOK.surface);
	});

	it('lets a decision win over what was read, step by step', () => {
		const decided = draft({ fonts: FONT_SYSTEMS[2], surface: SURFACES[0] });
		const look = lookSoFar(decided, read);
		expect(look.fonts).toBe(FONT_SYSTEMS[2]);
		expect(look.surface).toBe(SURFACES[0]);
		expect(look.roundness).toBe(ROUNDNESS[0]);
		expect(look.motion).toBe(MOTIONS[0]);
	});

	it('is lookOf without a preview', () => {
		const decided = draft({ fonts: FONT_SYSTEMS[2], roundness: ROUNDNESS[4] });
		expect(lookSoFar(decided)).toEqual(lookOf(decided));
	});

	it('does not change the default look or the preview it was given', () => {
		const before = { ...DEFAULT_LOOK };
		lookSoFar(null, read);
		expect(DEFAULT_LOOK).toEqual(before);
	});
});

describe('visualOpen', () => {
	it('is true until all five visual steps are decided', () => {
		expect(visualOpen(null)).toBe(true);
		expect(visualOpen(draft({ fonts: FONT_SYSTEMS[0] }))).toBe(true);
		expect(visualOpen(draft({ fonts: FONT_SYSTEMS[0], colors: NEUTRAL_PALETTE, roundness: ROUNDNESS[0], surface: SURFACES[0], motion: MOTIONS[0] }))).toBe(false);
	});
});
