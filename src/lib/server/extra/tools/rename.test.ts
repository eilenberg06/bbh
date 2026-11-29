// rename_brand: the name as it is stored, and what the tool refuses.
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '#lib/brand.ts';

const stored = vi.hoisted(() => ({ draft: { name: 'slow bread, baked before sunrise' } as Draft }));
vi.mock('../../draft.ts', () => ({
	updateDraft: async <T>(change: (draft: Draft) => T) => change(stored.draft)
}));

const { cleanName, tools } = await import('./rename.ts');
const rename = tools.find((tool) => tool.name === 'rename_brand')!;

describe('cleanName', () => {
	it('keeps the name as written, on one line', () => {
		expect(cleanName('  Lumen &\n Rye ')).toBe('Lumen & Rye');
		expect(cleanName('   ')).toBeUndefined();
		expect(cleanName(42)).toBeUndefined();
	});
});

describe('rename_brand', () => {
	it('renames the brand and says what it was', async () => {
		const reply = await rename.run!({ name: 'Lumen & Rye' }, { origin: '' });
		expect(reply.isError).toBeFalsy();
		expect(reply.text).toBe('The brand is now called "Lumen & Rye" (it was "slow bread, baked before sunrise").');
		expect(stored.draft.name).toBe('Lumen & Rye');
	});

	it('refuses an empty name and a sentence', async () => {
		expect((await rename.run!({ name: ' ' }, { origin: '' })).isError).toBe(true);
		expect((await rename.run!({ name: 'x'.repeat(61) }, { origin: '' })).isError).toBe(true);
		expect(stored.draft.name).toBe('Lumen & Rye');
	});
});
