// The confirmation word for calls that cannot be taken back: asked over MCP only, works once,
// for its action only, and for ten minutes.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-confirm-'));
	return { DATA_DIR: data.dir };
});

const { confirm, newWord, CONFIRM_MINUTES } = await import('./confirm.ts');
const { brandTools } = await import('./index.ts');
const { loadDraft } = await import('../draft.ts');

enterBrand(data.dir);
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const mcp = { origin: 'http://x.test', by: 'mcp' as const };
const wordOf = (text: string) => /confirm set to "([^"]+)"/.exec(text)?.[1];

describe('confirm', () => {
	it('passes at once outside MCP (the studio, where the person clicks)', async () => {
		expect(await confirm('a', 'does a.', undefined, { origin: '' })).toEqual({ ok: true });
	});

	it('asks first, then takes the word once', async () => {
		const asked = await confirm('a', 'does a.', undefined, mcp);
		expect(asked.ok).toBe(false);
		const word = wordOf(asked.ok ? '' : asked.text)!;
		expect(word).toMatch(/^[a-z]+-\d{3}$/);
		expect(asked.ok ? '' : asked.text).toContain('does a.');
		expect(await confirm('a', 'does a.', ` ${word.toUpperCase()} `, mcp)).toEqual({ ok: true });
		// Used up.
		expect((await confirm('a', 'does a.', word, mcp)).ok).toBe(false);
	});

	it('refuses a wrong word, a word for another action, and an old word', async () => {
		const asked = await confirm('b', 'does b.', undefined, mcp);
		const word = wordOf(asked.ok ? '' : asked.text)!;
		const other = await confirm('c', 'does c.', word, mcp);
		expect(other.ok).toBe(false);
		const wrong = await confirm('b', 'does b.', 'nope-000', mcp);
		expect(wrong.ok ? '' : wrong.text).toContain('is not the confirmation word');
		const latest = wordOf(wrong.ok ? '' : wrong.text)!;
		const late = await confirm('b', 'does b.', latest, mcp, Date.now() + (CONFIRM_MINUTES + 1) * 60_000);
		expect(late.ok ? '' : late.text).toContain('too old');
	});

	it('makes words that differ', () => {
		expect(new Set(Array.from({ length: 20 }, newWord)).size).toBeGreaterThan(10);
	});
});

describe('start_brand with replace over MCP', () => {
	const start = brandTools.find((tool) => tool.name === 'start_brand')!;
	it('discards only after the word, and says what would go', async () => {
		await start.run!({ name: 'First', idea: 'The first idea.', material: '' }, mcp);
		const asked = await start.run!({ name: 'Second', idea: 'The second idea.', material: '', replace: true }, mcp);
		expect(asked.isError).toBe(true);
		expect(asked.text).toContain('discards the brand "First" for good');
		expect((await loadDraft())?.name).toBe('First');
		const done = await start.run!({ name: 'Second', idea: 'The second idea.', material: '', replace: true, confirm: wordOf(asked.text) }, mcp);
		expect(done.isError).toBeFalsy();
		expect((await loadDraft())?.name).toBe('Second');
	});

	it('takes the name the brand was made with when none is given', async () => {
		const done = await start.run!({ idea: 'An idea without a name.', material: '', replace: true }, { origin: '' });
		expect(done.text).toContain('Started "Test"');
		expect((await loadDraft())?.name).toBe('Test');
	});

	it('needs no word in the studio', async () => {
		const done = await start.run!({ name: 'Third', idea: 'The third idea.', material: '', replace: true }, { origin: '' });
		expect(done.isError).toBeFalsy();
		expect((await loadDraft())?.name).toBe('Third');
	});
});
