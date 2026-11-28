// The colour adopter keeps the brand's own origin on alternatives that are still its colours, and
// the word adopters report a missing model as skipped, not failed.
import { describe, expect, it, vi } from 'vitest';
import type { Draft, Origin } from '#lib/brand.ts';
import type { Evidence, Reading } from '../index.ts';

const origin: Origin = { from: 'captured', sources: ['website-a'], confidence: 0.6, note: 'Rye red on buttons' };

vi.mock('../colors/reading.ts', () => ({
	readColors: (): Reading<'colors'> => ({
		area: 'colors',
		value: {} as Reading<'colors'>['value'],
		title: 'As on lumen.example',
		reason: 'seen',
		origin,
		alternatives: [
			{ title: 'Repaired for contrast', reason: 'moved', value: {} as Reading<'colors'>['value'] },
			{ title: 'Computed from Rye red', reason: 'derived', value: {} as Reading<'colors'>['value'] }
		]
	})
}));

vi.mock('../words/read.ts', () => ({
	NO_KEY: 'no model',
	readWords: async () => ({ corpus: { hasWords: true, pictures: { described: [] } }, why: 'no model' })
}));

const { adopter: colors } = await import('./colors.ts');
const { adopters: words } = await import('./words.ts');
const { Skipped } = await import('../skipped.ts');

const evidence = { draft: { name: 'Lumen & Rye' } as Draft, sources: [], extracts: [] } as Evidence;

describe('the colour adopter', () => {
	it('marks the repaired palette as the brand’s own and leaves the computed one ours', async () => {
		const reading = (await colors.read(evidence)) as Reading<'colors'>;
		const [repaired, computed] = reading.alternatives!;
		expect(repaired.origin).toMatchObject({ from: 'captured', sources: ['website-a'], confidence: 0.6 });
		expect(repaired.origin?.note).toContain('Repaired for contrast');
		expect(computed.origin).toBeUndefined();
	});
});

describe('the word adopters without a model', () => {
	it('skip strategy and values instead of failing', async () => {
		for (const area of ['strategy', 'values']) {
			const adopter = words.find((entry) => entry.area === area)!;
			await expect(adopter.read(evidence)).rejects.toBeInstanceOf(Skipped);
		}
	});
});
