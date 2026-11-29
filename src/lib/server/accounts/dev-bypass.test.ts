// The dev server's sign-in bypass: off in a build whatever the setting says, off unless asked for,
// an admin with an account of its own when on, and off for a browser that asked to look signed out.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Cookies } from '@sveltejs/kit';
import { afterAll, describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-dev-bypass-'));
	return { DATA_DIR: data.dir };
});

const { bypassEmail, bypassUser, DEV_OUT_COOKIE } = await import('./dev-bypass.ts');
const { findAccount, checkPassword } = await import('./accounts.ts');
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

function jar(start: Record<string, string> = {}) {
	const values = new Map(Object.entries(start));
	return {
		values,
		cookies: {
			get: (name: string) => values.get(name),
			set: (name: string, value: string) => void values.set(name, value),
			delete: (name: string) => void values.delete(name)
		} as unknown as Cookies
	};
}
const at = (query = '') => new URL(`http://localhost:5173/${query}`);

describe('the dev sign-in bypass', () => {
	it('does nothing in a build, whatever the setting says', async () => {
		expect(await bypassUser({ dev: false, setting: '1', cookies: jar().cookies, url: at() })).toBeNull();
		expect(await bypassUser({ dev: false, setting: 'ada@example.com', cookies: jar().cookies, url: at() })).toBeNull();
		expect(await findAccount('dev@localhost')).toBeUndefined();
	});

	it('is off unless asked for', async () => {
		for (const setting of [undefined, '', '0', 'false', 'off'])
			expect(await bypassUser({ dev: true, setting, cookies: jar().cookies, url: at() })).toBeNull();
	});

	it('lets the visitor in as an admin with an account of its own, which no password opens', async () => {
		const user = await bypassUser({ dev: true, setting: '1', cookies: jar().cookies, url: at() });
		expect(user).toMatchObject({ email: 'dev@localhost', admin: true, bypass: true });
		const account = await findAccount('dev@localhost');
		expect(account?.id).toBe(user?.id);
		expect(await checkPassword('dev@localhost', '')).toBeUndefined();
		// The same account every time.
		expect((await bypassUser({ dev: true, setting: 'yes', cookies: jar().cookies, url: at() }))?.id).toBe(user?.id);
	});

	it('may name another email', () => {
		expect(bypassEmail('  Ada@Example.com ')).toBe('ada@example.com');
		expect(bypassEmail('1')).toBe('dev@localhost');
		expect(bypassEmail('not an email')).toBe('dev@localhost');
	});

	it('looks signed out for a browser that asked, until it asks back', async () => {
		const browser = jar();
		expect(await bypassUser({ dev: true, setting: '1', cookies: browser.cookies, url: at('?signedout=1') })).toBeNull();
		expect(browser.values.get(DEV_OUT_COOKIE)).toBe('1');
		expect(await bypassUser({ dev: true, setting: '1', cookies: browser.cookies, url: at('kit') })).toBeNull();
		expect(await bypassUser({ dev: true, setting: '1', cookies: browser.cookies, url: at('?signedout=0') })).toMatchObject({ admin: true });
		expect(browser.values.has(DEV_OUT_COOKIE)).toBe(false);
	});
});
