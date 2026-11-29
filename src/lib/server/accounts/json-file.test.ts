// A damaged file in the data folder: sessions and limits start again empty (the damaged copy kept
// aside), accounts and invites are never written over and are read again once repaired.
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-json-file-'));
	return { DATA_DIR: data.dir };
});

const { JsonFile } = await import('./json-file.ts');
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));
vi.spyOn(console, 'error').mockImplementation(() => {});

describe('a damaged file', () => {
	it('that may be lost starts empty, and the damaged copy is kept aside', async () => {
		writeFileSync(path.join(data.dir, 'limits-test.json'), '{"half": [1, 2');
		const file = new JsonFile<Record<string, number[]>>('limits-test.json', () => ({}), 'reset');
		expect(await file.read()).toEqual({});
		await file.update((all) => void (all.fresh = [1]));
		expect(JSON.parse(readFileSync(path.join(data.dir, 'limits-test.json'), 'utf8'))).toEqual({ fresh: [1] });
		const aside = readdirSync(data.dir).filter((name) => name.startsWith('limits-test.json.damaged-'));
		expect(aside).toHaveLength(1);
		expect(readFileSync(path.join(data.dir, aside[0]), 'utf8')).toBe('{"half": [1, 2');
	});

	it('that must not be lost is refused, never written over, and read again once repaired', async () => {
		writeFileSync(path.join(data.dir, 'accounts-test.json'), '{"accounts": [');
		const file = new JsonFile<{ accounts: string[] }>('accounts-test.json', () => ({ accounts: [] }));
		await expect(file.read()).rejects.toThrow(/cannot be read/);
		await expect(file.update((all) => void all.accounts.push('x'))).rejects.toThrow(/cannot be read/);
		expect(readFileSync(path.join(data.dir, 'accounts-test.json'), 'utf8')).toBe('{"accounts": [');
		writeFileSync(path.join(data.dir, 'accounts-test.json'), '{"accounts": ["ada"]}');
		expect(await file.read()).toEqual({ accounts: ['ada'] });
	});
});
