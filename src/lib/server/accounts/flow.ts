import { joinInvitedBrand } from './brand-invite.ts';
import { accountById, checkPassword, createAccount, findAccount, newAccountProblem, newId, noteSignIn, setPassword } from './accounts.ts';
import { QUOTA, adminFor, normalizeEmail, vonageSettings, type Admin } from './config.ts';
import { INVITE_REFUSED, readInvite, releaseInvite, useInvite, type Invite } from './invites.ts';
import { limits, lockoutMessage, RULES } from './limits.ts';
import { hashPassword, verifyPassword } from './password.ts';
import { completeSession, createSession, endSession, endSessionsOf, setPendingCode, type Session } from './sessions.ts';
import { verifyClient, type VerifyClient, type VerifyTrouble } from './vonage.ts';

/**
 * Signing up (by invite) and signing in, step by step, for the form actions of /signup and /signin. Customers
 * are done after the password. Admins (by `ADMIN_EMAILS`) then get a code from Vonage Verify and
 * their session waits as `code` until it is confirmed; an admin's sign-up only makes the account
 * once the code shows the phone is theirs, so nobody can claim a team email first.
 *
 * Every refusal is a sentence for the page and the field it belongs next to.
 */

export type Who = { address: string; device: string };
export type Field = 'email' | 'password' | 'repeat' | 'code' | 'form';
export type Outcome =
	| { kind: 'signed-in'; token: string; next: string }
	| { kind: 'code'; token: string }
	| { kind: 'refused'; status: number; field: Field; message: string };

const refused = (field: Field, message: string, status = 400): Outcome => ({ kind: 'refused', status, field, message });

const WRONG = 'That email and password do not match an account.';

/** A client for the configured settings, or why there is none. */
function makeClient(): VerifyClient | { why: string } {
	const settings = vonageSettings();
	return settings.ready ? verifyClient(settings) : { why: settings.why };
}

/** "the number ending in 67", or "a•••@example.com" for codes by email. Never the whole of either. */
export function hintFor(to: string, channel: 'phone' | 'email'): string {
	if (channel === 'email') {
		const [name, domain] = to.split('@');
		return `${name.slice(0, 1)}•••@${domain}`;
	}
	return `the number ending in ${to.replace(/\D/g, '').slice(-2)}`;
}

const TROUBLE: Record<VerifyTrouble, string> = {
	throttled: 'The code service is busy right now. Wait a minute, then send a new code.',
	concurrent: 'A code was sent moments ago. Use that one, or wait five minutes for it to run out and send a new one.',
	down: 'The code service could not be reached. Try again in a minute.',
	credentials:
		'The code service refused this server’s credentials (VONAGE_API_KEY, VONAGE_API_SECRET). Ordinary accounts are not affected.',
	credit: 'The code service account has run out of credit, so no code can be sent.',
	rejected: 'The code service refused to send a code.'
};

type Sent = { ok: true; requestId: string; sentTo: string } | { ok: false; message: string; final: boolean };

/** Asks Vonage for a code to the admin's configured number (or address, for codes by email). */
async function sendCode(admin: Admin, who: Who): Promise<Sent> {
	const client = makeClient();
	if ('why' in client) return { ok: false, message: client.why, final: true };
	const settings = vonageSettings();
	const byEmail = settings.ready && settings.channel === 'email';
	const to = byEmail ? admin.email : admin.phone;
	if (!to)
		return {
			ok: false,
			final: true,
			message: 'No phone number is set for this team account, so no code can be sent. It goes next to the email in ADMIN_EMAILS (name@example.com:+491701234567).'
		};
	for (const [rule, key] of [
		[RULES.codesSentPerAccount, admin.email],
		[RULES.codesSentPerAddress, who.address]
	] as const) {
		const verdict = await limits.check(rule, key);
		if (!verdict.ok) return { ok: false, final: false, message: lockoutMessage(verdict, 'codes sent') };
	}
	await limits.hit(RULES.codesSentPerAccount, admin.email);
	await limits.hit(RULES.codesSentPerAddress, who.address);
	const started = await client.start(to);
	if (!started.ok) {
		console.warn(`[accounts] code not sent: ${started.trouble}${started.detail ? ` (${started.detail})` : ''}`);
		return { ok: false, final: false, message: TROUBLE[started.trouble] };
	}
	return { ok: true, requestId: started.requestId, sentTo: hintFor(to, byEmail ? 'email' : 'phone') };
}

/**
 * After a right password: a session for a customer, or a waiting one with a code on its way for an
 * admin. `signupHash` is set when this is an admin's sign-up (no account yet).
 */
async function afterPassword(email: string, accountId: string | undefined, next: string, who: Who, signupHash?: string): Promise<Outcome> {
	const admin = adminFor(email);
	if (!admin) {
		const { token } = await createSession({ state: 'active', accountId, email, device: who.device });
		if (accountId) await noteSignIn(accountId);
		return { kind: 'signed-in', token, next };
	}
	const sent = await sendCode(admin, who);
	if (!sent.ok && sent.final) return refused('form', sent.message, 503);
	const { token } = await createSession({
		state: 'code',
		accountId,
		email,
		device: who.device,
		code: {
			requestId: sent.ok ? sent.requestId : '',
			sentTo: sent.ok ? sent.sentTo : '',
			sentAt: Date.now(),
			next,
			...(signupHash ? { signupHash } : {})
		}
	});
	return { kind: 'code', token };
}

/** Too many attempts from this address, or wrong passwords for this email: the same words either way. */
async function locked(email: string, who: Who): Promise<Outcome | undefined> {
	const fromAddress = await limits.take(RULES.signInPerAddress, who.address);
	if (!fromAddress.ok) return refused('form', lockoutMessage(fromAddress), 429);
	const forEmail = await limits.check(RULES.passwordPerEmail, normalizeEmail(email));
	if (!forEmail.ok) return refused('form', lockoutMessage(forEmail), 429);
	return undefined;
}

export async function signIn(email: string, password: string, next: string, who: Who): Promise<Outcome> {
	if (!email.trim()) return refused('email', 'Enter your email address.');
	if (!password) return refused('password', 'Enter your password.');
	const lock = await locked(email, who);
	if (lock) return lock;
	const account = await checkPassword(email, password);
	if (!account) {
		await limits.hit(RULES.passwordPerEmail, normalizeEmail(email));
		const after = await limits.check(RULES.passwordPerEmail, normalizeEmail(email));
		return after.ok ? refused('password', WRONG) : refused('form', lockoutMessage(after), 429);
	}
	await limits.clear(RULES.passwordPerEmail, account.email);
	return afterPassword(account.email, account.id, next, who);
}

/**
 * A new account, by invite only. The one exception is an email on `ADMIN_EMAILS`: our team's own
 * first account (otherwise nobody could ever get in), which still waits for the code. The invite is
 * checked before anything else, so without a valid one nothing tells whether an email has an account.
 */
export async function signUp(email: string, password: string, next: string, who: Who, inviteToken: string | null): Promise<Outcome> {
	const normalized = normalizeEmail(email);
	const team = adminFor(normalized) !== undefined;
	let invite: Invite | undefined;
	if (!team) {
		if (!inviteToken) return refused('form', INVITE_REFUSED.missing, 403);
		const read = await readInvite(inviteToken);
		if (!read.ok) return refused('form', INVITE_REFUSED[read.reason], 403);
		invite = read.invite;
		if (invite.email && invite.email !== normalized)
			return refused('email', 'This invite is for a different email address. Use that one, or ask for an invite to this one.', 403);
	}
	const problem = newAccountProblem(email, password);
	if (problem) return refused(problem.field, problem.message);
	const fromAddress = await limits.take(RULES.signUpPerAddress, who.address);
	if (!fromAddress.ok) return refused('form', lockoutMessage(fromAddress, 'new accounts from here'), 429);
	if (await findAccount(normalized)) return refused('email', 'There is already an account with this email. Sign in instead.');
	if (team) return afterPassword(normalized, undefined, next, who, await hashPassword(password));
	// Use the invite first, so that of two sign-ups with one link only one gets an account.
	const id = newId();
	// A brand invite made by a customer opens a sign-up; one account's may bring in only so many a day.
	const maker = invite?.brand ? await accountById(invite.createdBy) : undefined;
	const limited = Boolean(invite?.brand) && !(maker && adminFor(maker.email));
	const used = await useInvite(inviteToken!, id, { newAccount: limited ? { perDay: QUOTA.newAccountsPerDay } : {} });
	if (!used.ok) return refused('form', INVITE_REFUSED[used.reason], used.reason === 'minted' ? 429 : 403);
	const created = await createAccount(normalized, { plain: password }, id);
	if (!created.ok) {
		await releaseInvite(inviteToken!, id);
		return refused(created.field, created.message);
	}
	// An invite from a brand's people makes the new account one of them, and it lands in that brand.
	const brand = await joinInvitedBrand(used.invite, created.account.id);
	return afterPassword(created.account.email, created.account.id, brand ? `/b/${brand.slug}` : next, who);
}

/** Checks the code a waiting admin session was sent. */
export async function confirmCode(session: Session, typed: string, who: Who): Promise<Outcome> {
	const pending = session.code;
	if (session.state !== 'code' || !pending) return refused('form', 'There is no code waiting. Sign in again.');
	if (!pending.requestId) return refused('code', 'No code has been sent yet. Send one first.');
	const code = typed.replace(/[\s-]/g, '');
	if (!/^\d{4,10}$/.test(code)) return refused('code', 'Enter the digits from the message.');
	const tries = await limits.take(RULES.codePerAccount, session.email);
	if (!tries.ok) return refused('code', lockoutMessage(tries), 429);
	const client = makeClient();
	if ('why' in client) return refused('form', client.why, 503);
	const checked = await client.check(pending.requestId, code);
	if (!checked.ok) {
		if (checked.outcome === 'wrong') return refused('code', 'That code is not right. Check the message and try again.');
		if (checked.outcome === 'trouble') return refused('form', TROUBLE[checked.trouble], 503);
		await setPendingCode(session.id, { ...pending, requestId: '' });
		return refused(
			'code',
			checked.outcome === 'expired'
				? 'This code has run out, or a wrong one was entered too often. Send a new code.'
				: 'This code was already used. Send a new code.',
			410
		);
	}
	let accountId = session.accountId;
	if (!accountId) {
		if (!pending.signupHash) return refused('form', 'There is no code waiting. Sign in again.');
		const created = await createAccount(session.email, { hash: pending.signupHash });
		if (!created.ok) {
			await endSession(session.id);
			return refused('form', created.message, 409);
		}
		accountId = created.account.id;
	}
	const token = await completeSession(session.id, accountId);
	if (!token) return refused('form', 'This sign-in ran out of time. Sign in again.', 410);
	await noteSignIn(accountId);
	await limits.clear(RULES.codePerAccount, session.email);
	return { kind: 'signed-in', token, next: pending.next };
}

/** A new code for a waiting session: the old request is cancelled first, where Vonage allows it. */
export async function resendCode(session: Session, who: Who): Promise<Outcome | undefined> {
	const pending = session.code;
	const admin = adminFor(session.email);
	if (session.state !== 'code' || !pending || !admin) return refused('form', 'There is no code waiting. Sign in again.');
	const client = makeClient();
	if (pending.requestId && !('why' in client)) await client.cancel(pending.requestId);
	const sent = await sendCode(admin, who);
	if (!sent.ok) return refused('form', sent.message, sent.final ? 503 : 429);
	await setPendingCode(session.id, { ...pending, requestId: sent.requestId, sentTo: sent.sentTo, sentAt: Date.now() });
	return undefined;
}

/** Changes a password after checking the current one; every other session of the account ends. */
export async function changePassword(
	accountId: string,
	sessionId: string,
	current: string,
	next: string,
	repeat: string
): Promise<{ ok: true; ended: number } | { ok: false; field: 'current' | 'password' | 'repeat'; message: string }> {
	const account = await accountById(accountId);
	if (!account) return { ok: false, field: 'current', message: 'This account no longer exists.' };
	const tries = await limits.check(RULES.passwordChange, account.id);
	if (!tries.ok) return { ok: false, field: 'current', message: lockoutMessage(tries) };
	if (!(await verifyPassword(current, account.passwordHash))) {
		await limits.hit(RULES.passwordChange, account.id);
		return { ok: false, field: 'current', message: 'That is not your current password.' };
	}
	if (next !== repeat) return { ok: false, field: 'repeat', message: 'The two new passwords are not the same.' };
	if (next === current) return { ok: false, field: 'password', message: 'The new password is the same as the current one.' };
	const set = await setPassword(account.id, next);
	if (!set.ok) return { ok: false, field: 'password', message: set.message };
	await limits.clear(RULES.passwordChange, account.id);
	return { ok: true, ended: await endSessionsOf(account.id, sessionId) };
}
