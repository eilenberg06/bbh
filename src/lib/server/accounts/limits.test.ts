// Rate limits: the window, the lockout and when it opens again, clearing, keys kept apart, a restart.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-limits-'));
	return { DATA_DIR: data.dir };
});

const { Limits, lockoutMessage } = await import('./limits.ts');

afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const MINUTE = 60_000;
const rule = { name: 'test', max: 3, windowMs: 10 * MINUTE };

describe('rate limits', () => {
	it('lock a key after max attempts and open it as the oldest leaves the window', async () => {
		let now = 1_000_000;
		const limits = new Limits({ key: 'limits-a.json', now: () => now });
		for (let i = 0; i < 3; i++) {
			expect((await limits.take(rule, 'ada@example.com')).ok).toBe(true);
			now += MINUTE;
		}
		const locked = await limits.check(rule, 'ada@example.com');
		expect(locked).toEqual({ ok: false, retryAfterMs: 7 * MINUTE });
		expect(lockoutMessage(locked as { retryAfterMs: number })).toBe('Too many tries. Wait 7 minutes, then try again.');
		// Another key is not affected; the same key in other case is.
		expect((await limits.check(rule, 'bob@example.com')).ok).toBe(true);
		expect((await limits.check(rule, 'ADA@example.com')).ok).toBe(false);
		now += 7 * MINUTE;
		expect((await limits.check(rule, 'ada@example.com')).ok).toBe(true);
	});

	it('does not count a refused attempt in take, and forgets on clear', async () => {
		let now = 5_000_000;
		const limits = new Limits({ key: 'limits-b.json', now: () => now });
		for (let i = 0; i < 5; i++) await limits.take(rule, 'k');
		now += 10 * MINUTE + 1;
		expect((await limits.check(rule, 'k')).ok).toBe(true);
		for (let i = 0; i < 3; i++) await limits.hit(rule, 'k');
		expect((await limits.check(rule, 'k')).ok).toBe(false);
		await limits.clear(rule, 'k');
		expect((await limits.check(rule, 'k')).ok).toBe(true);
	});

	it('hold over a restart, and store no email or address in clear', async () => {
		const now = 9_000_000;
		const first = new Limits({ key: 'limits-c.json', now: () => now });
		for (let i = 0; i < 3; i++) await first.hit(rule, '203.0.113.7');
		const second = new Limits({ key: 'limits-c.json', now: () => now + MINUTE });
		expect((await second.check(rule, '203.0.113.7')).ok).toBe(false);
		expect(readFileSync(path.join(data.dir, 'limits-c.json'), 'utf8')).not.toContain('203.0.113.7');
	});

	it('say "1 minute" in the singular and never less than a minute', () => {
		expect(lockoutMessage({ retryAfterMs: 5_000 })).toBe('Too many tries. Wait 1 minute, then try again.');
		expect(lockoutMessage({ retryAfterMs: 61_000 }, 'codes sent')).toBe('Too many codes sent. Wait 2 minutes, then try again.');
	});
});
