// Sessions: tokens stored hashed, reading one back, 30 days without use, the code step, ending them, and next addresses.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-sessions-'));
	return { DATA_DIR: data.dir };
});

const sessions = await import('./sessions.ts');
const { safeNext, hereOf } = await import('./guard.ts');

afterAll(() => rmSync(data.dir, { recursive: true, force: true }));
afterEach(() => vi.useRealTimers());

const base = { email: 'ada@example.com', device: 'Chrome on macOS' };

describe('sessions', () => {
	it('keep only a hash of the token, and find the session by the token', async () => {
		const { token, session } = await sessions.createSession({ ...base, state: 'active', accountId: 'a1' });
		expect(token).toMatch(/^[\w-]{43}$/);
		expect(readFileSync(path.join(data.dir, 'sessions.json'), 'utf8')).not.toContain(token);
		expect((await sessions.sessionFromToken(token))?.session.id).toBe(session.id);
		expect(await sessions.sessionFromToken(`${token}x`)).toBeUndefined();
		expect(await sessions.sessionFromToken('')).toBeUndefined();
		expect(await sessions.sessionFromToken(undefined)).toBeUndefined();
	});

	it('run out after 30 days without use, and live on while used', async () => {
		vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z'), toFake: ['Date'] });
		const { token } = await sessions.createSession({ ...base, state: 'active', accountId: 'a2' });
		vi.setSystemTime(new Date('2026-01-29T00:00:00Z'));
		expect((await sessions.sessionFromToken(token))?.renewed).toBe(true);
		vi.setSystemTime(new Date('2026-02-25T00:00:00Z'));
		expect(await sessions.sessionFromToken(token)).toBeDefined();
		vi.setSystemTime(new Date('2026-03-28T00:00:00Z'));
		expect(await sessions.sessionFromToken(token)).toBeUndefined();
	});

	it('wait for a code for ten minutes, and get a new token once it is confirmed', async () => {
		vi.useFakeTimers({ now: new Date('2026-05-01T10:00:00Z'), toFake: ['Date'] });
		const code = { requestId: 'r', sentTo: 'the number ending in 67', sentAt: Date.now(), next: '/kit' };
		const { token, session } = await sessions.createSession({ ...base, state: 'code', accountId: 'a3', code });
		expect((await sessions.sessionFromToken(token))?.session.state).toBe('code');
		const fresh = await sessions.completeSession(session.id, 'a3');
		expect(fresh).toBeDefined();
		expect(await sessions.sessionFromToken(token)).toBeUndefined();
		const after = (await sessions.sessionFromToken(fresh))!.session;
		expect(after).toMatchObject({ state: 'active', secondFactor: true });
		expect(after.code).toBeUndefined();
		// A second waiting session that is not confirmed in time.
		const late = await sessions.createSession({ ...base, state: 'code', accountId: 'a3', code });
		vi.setSystemTime(new Date('2026-05-01T10:11:00Z'));
		expect(await sessions.sessionFromToken(late.token)).toBeUndefined();
		expect(await sessions.completeSession(late.session.id, 'a3')).toBeUndefined();
	});

	it('end one, or all of an account but the one in use', async () => {
		const a = await sessions.createSession({ ...base, state: 'active', accountId: 'a4' });
		const b = await sessions.createSession({ ...base, state: 'active', accountId: 'a4' });
		const c = await sessions.createSession({ ...base, state: 'active', accountId: 'a4' });
		const other = await sessions.createSession({ ...base, state: 'active', accountId: 'a5' });
		expect((await sessions.sessionsOf('a4')).map((s) => s.id).sort()).toEqual([a, b, c].map((s) => s.session.id).sort());
		await sessions.endSession(a.session.id);
		expect(await sessions.sessionFromToken(a.token)).toBeUndefined();
		expect(await sessions.endSessionsOf('a4', c.session.id)).toBe(1);
		expect(await sessions.sessionFromToken(b.token)).toBeUndefined();
		expect(await sessions.sessionFromToken(c.token)).toBeDefined();
		expect(await sessions.sessionFromToken(other.token)).toBeDefined();
	});

	it('name the browser in a few words', () => {
		expect(sessions.deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36')).toBe('Chrome on macOS');
		expect(sessions.deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iOS');
		expect(sessions.deviceName('curl/8.5.0')).toBe('A script');
		expect(sessions.deviceName(null)).toBe('A browser');
	});
});

describe('next addresses', () => {
	it('allow paths on this site and nothing else', () => {
		expect(safeNext('/kit/colors?mode=dark#top')).toBe('/kit/colors?mode=dark#top');
		for (const bad of [
			'https://evil.example/',
			'//evil.example/',
			'/\\evil.example',
			'\\\\evil.example',
			'javascript:alert(1)',
			'/kit\n',
			'kit',
			'/signin?next=/kit',
			'/signout',
			'',
			null,
			undefined,
			`/${'a'.repeat(2001)}`
		])
			expect(safeNext(bad)).toBe('/start');
		expect(safeNext('/%2F%2Fevil.example')).toBe('/%2F%2Fevil.example');
	});

	it('come back to the page without its form action', () => {
		expect(hereOf(new URL('http://x/account?/password&mode=dark'))).toBe('/account?mode=dark');
		expect(hereOf(new URL('http://x/kit'))).toBe('/kit');
	});
});
