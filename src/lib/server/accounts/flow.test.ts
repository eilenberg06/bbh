// Signing up by invite and signing in, with the team's code step against a stand-in of Vonage Verify:
// no invite, wrong, expired, used, revoked and bound invites, the admin bootstrap, wrong passwords and
// the lockout, right, wrong and run-out codes, and an admin without Vonage credentials.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Outcome } from './flow.ts';
import { startStandIn, type StandIn } from './verify-standin.ts';

// Every name the code reads must exist on the mock, even when unset.
const env = vi.hoisted(
	() =>
		Object.fromEntries(
			['DATA_DIR', 'ADMIN_EMAILS', 'VONAGE_API_KEY', 'VONAGE_API_SECRET', 'VONAGE_CHANNEL', 'VONAGE_WHATSAPP_FROM', 'VONAGE_BASE_URL'].map(
				(name) => [name, undefined]
			)
		) as Record<string, string | undefined>
);
vi.mock('$app/env/private', () => {
	env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'bbh-flow-'));
	return env;
});

const flow = await import('./flow.ts');
const invites = await import('./invites.ts');
const { findAccount } = await import('./accounts.ts');
const { sessionFromToken } = await import('./sessions.ts');

let standIn: StandIn;
beforeAll(async () => {
	standIn = await startStandIn();
	Object.assign(env, {
		ADMIN_EMAILS: 'ada@example.com:+491701234567, bea@example.com:+491709876543',
		VONAGE_API_KEY: 'test-key',
		VONAGE_API_SECRET: 'test-secret',
		VONAGE_BASE_URL: standIn.url
	});
});
afterAll(async () => {
	await standIn.close();
	rmSync(env.DATA_DIR!, { recursive: true, force: true });
});
afterEach(() => vi.useRealTimers());

let address = 0;
const who = () => ({ address: `198.51.100.${address++}`, device: 'Chrome on macOS' });
const PASSWORD = 'a long enough password';

async function session(outcome: Outcome) {
	if (outcome.kind === 'refused') throw new Error(`refused: ${outcome.message}`);
	return (await sessionFromToken(outcome.token))!.session;
}

describe('sign-up by invite', () => {
	it('refuses without an invite, and never says whether the email has an account', async () => {
		const first = await flow.signUp('carl@example.com', PASSWORD, '/kit', who(), null);
		expect(first).toMatchObject({ kind: 'refused', field: 'form', message: invites.INVITE_REFUSED.missing });
		const { token } = await invites.createInvite({ createdBy: 'team' });
		expect((await flow.signUp('carl@example.com', PASSWORD, '/kit', who(), token)).kind).toBe('signed-in');
		// Now that the account exists, the answer without an invite is word for word the same.
		expect(await flow.signUp('carl@example.com', PASSWORD, '/kit', who(), null)).toEqual(first);
		expect(await flow.signUp('carl@example.com', 'short', '/kit', who(), 'made-up')).toMatchObject({ message: invites.INVITE_REFUSED.unknown });
	});

	it('refuses a used, revoked or expired invite, each in its own words', async () => {
		const used = await invites.createInvite({ createdBy: 'team' });
		expect((await flow.signUp('dora@example.com', PASSWORD, '/kit', who(), used.token)).kind).toBe('signed-in');
		expect(await flow.signUp('emil@example.com', PASSWORD, '/kit', who(), used.token)).toMatchObject({ message: invites.INVITE_REFUSED.used });

		const revoked = await invites.createInvite({ createdBy: 'team' });
		expect(await invites.revokeInvite(revoked.invite.id)).toBe(true);
		expect(await invites.revokeInvite(revoked.invite.id)).toBe(false);
		expect(await flow.signUp('emil@example.com', PASSWORD, '/kit', who(), revoked.token)).toMatchObject({ message: invites.INVITE_REFUSED.revoked });

		vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
		const old = await invites.createInvite({ createdBy: 'team' });
		vi.setSystemTime(Date.now() + 15 * 24 * 60 * 60 * 1000);
		expect(await flow.signUp('emil@example.com', PASSWORD, '/kit', who(), old.token)).toMatchObject({ message: invites.INVITE_REFUSED.expired });
		expect(await findAccount('emil@example.com')).toBeUndefined();
	});

	it('keeps an invite bound to one email for that email, and hands back its brand', async () => {
		const { token } = await invites.createInvite({ createdBy: 'team', email: 'Finn@Example.com', brand: 'halde' });
		expect(await flow.signUp('someone@example.com', PASSWORD, '/kit', who(), token)).toMatchObject({ kind: 'refused', field: 'email' });
		expect((await invites.readInvite(token)).ok).toBe(true);
		expect((await flow.signUp('finn@example.com', PASSWORD, '/kit', who(), token)).kind).toBe('signed-in');
		const account = (await findAccount('finn@example.com'))!;
		expect((await invites.invitesUsedBy(account.id)).map((invite) => invite.brand)).toEqual(['halde']);
	});

	it('lets one of two sign-ups with the same link through', async () => {
		const { token } = await invites.createInvite({ createdBy: 'team' });
		const results = await Promise.all([
			flow.signUp('gus@example.com', PASSWORD, '/kit', who(), token),
			flow.signUp('hana@example.com', PASSWORD, '/kit', who(), token)
		]);
		expect(results.filter((result) => result.kind === 'signed-in')).toHaveLength(1);
	});

	it('lets a team email make its first account without an invite, once the code is confirmed', async () => {
		const outcome = await flow.signUp('ada@example.com', PASSWORD, '/admin', who(), null);
		expect(outcome.kind).toBe('code');
		const waiting = await session(outcome);
		expect(waiting.code?.sentTo).toBe('the number ending in 67');
		expect(standIn.sent.at(-1)?.to).toBe('491701234567');
		expect(await findAccount('ada@example.com')).toBeUndefined();
		const done = await flow.confirmCode(waiting, '123 456', who());
		expect(done).toMatchObject({ kind: 'signed-in', next: '/admin' });
		expect(await session(done)).toMatchObject({ state: 'active', secondFactor: true });
		expect(await findAccount('ada@example.com')).toBeDefined();
	});
});

describe('sign-in', () => {
	it('signs a customer in after the password, and refuses a wrong one in the same words as no account', async () => {
		expect((await flow.signIn('carl@example.com', PASSWORD, '/kit', who())).kind).toBe('signed-in');
		const wrong = await flow.signIn('carl@example.com', 'not the password', '/kit', who());
		const nobody = await flow.signIn('nobody@example.com', 'not the password', '/kit', who());
		expect(wrong).toEqual(nobody);
		expect(wrong).toMatchObject({ kind: 'refused', field: 'password' });
	});

	it('locks an email after five wrong passwords, whether or not it has an account', async () => {
		for (const email of ['dora@example.com', 'ghost@example.com']) {
			const results = [];
			for (let i = 0; i < 6; i++) results.push(await flow.signIn(email, 'wrong password', '/kit', who()));
			expect(results.slice(0, 4).every((result) => result.kind === 'refused' && result.field === 'password')).toBe(true);
			expect(results[4]).toMatchObject({ status: 429, message: 'Too many tries. Wait 15 minutes, then try again.' });
			expect(results[5]).toEqual(results[4]);
		}
		// Even the right password waits.
		expect(await flow.signIn('dora@example.com', PASSWORD, '/kit', who())).toMatchObject({ status: 429 });
	});

	it('asks an admin for the code, refuses a wrong one, and lets the right one in', async () => {
		const outcome = await flow.signIn('ada@example.com', PASSWORD, '/admin', who());
		expect(outcome.kind).toBe('code');
		const waiting = await session(outcome);
		expect(waiting.state).toBe('code');
		expect(await flow.confirmCode(waiting, '999999', who())).toMatchObject({ field: 'code', message: expect.stringMatching(/not right/) });
		expect(await flow.confirmCode(waiting, 'abc', who())).toMatchObject({ field: 'code' });
		expect(await flow.confirmCode(waiting, '123456', who())).toMatchObject({ kind: 'signed-in', next: '/admin' });
	});

	it('says the code ran out, and a new one can be sent', async () => {
		const waiting = await session(await flow.signIn('ada@example.com', PASSWORD, '/admin', who()));
		standIn.set({ expire: true });
		expect(await flow.confirmCode(waiting, '123456', who())).toMatchObject({ status: 410, message: expect.stringMatching(/run out/) });
		const before = standIn.sent.length;
		expect(await flow.resendCode(waiting, who())).toBeUndefined();
		expect(standIn.sent.length).toBe(before + 1);
	});

	it('says the code service is busy when Vonage throttles', async () => {
		standIn.set({ throttle: true });
		try {
			const outcome = await flow.signUp('bea@example.com', PASSWORD, '/admin', who(), null);
			// The password was right: the session waits, with no code sent yet and the reason on the page.
			expect(outcome.kind).toBe('code');
			expect((await session(outcome)).code?.requestId).toBe('');
		} finally {
			standIn.set({ throttle: false, expire: true });
		}
	});

	it('refuses an admin without Vonage credentials in plain words, and leaves customers alone', async () => {
		const key = env.VONAGE_API_KEY;
		env.VONAGE_API_KEY = '';
		try {
			const outcome = await flow.signIn('ada@example.com', PASSWORD, '/admin', who());
			expect(outcome).toMatchObject({ kind: 'refused', status: 503, message: expect.stringMatching(/VONAGE_API_KEY and VONAGE_API_SECRET/) });
			expect((await flow.signIn('carl@example.com', PASSWORD, '/kit', who())).kind).toBe('signed-in');
		} finally {
			env.VONAGE_API_KEY = key;
		}
	});
});
