import { createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { newId } from './accounts.ts';
import { JsonFile } from './json-file.ts';

/**
 * Sessions: an opaque random token in a cookie, stored on the server only as its hash, so a copy
 * of the data folder opens nothing. A session ends after 30 days without use, when its person
 * signs out, or when it is ended from `/account` or `/admin`.
 *
 * An admin's session starts as `code`: the password was right, the code is not yet confirmed. It
 * opens nothing (it never becomes `locals.user`), lives ten minutes, and gets a new token when the
 * code is confirmed, so a token seen before that point is worth nothing afterwards.
 */

export const COOKIE = 'bbh_session';
export const IDLE_MS = 30 * 24 * 60 * 60 * 1000;
export const CODE_MS = 10 * 60 * 1000;
/** How stale `lastSeenAt` may get before a request writes it again (a write per request is too many). */
const TOUCH_MS = 5 * 60 * 1000;

export type PendingCode = {
	/** Vonage's request id; empty when sending failed and the page offers to try again. */
	requestId: string;
	/** "the number ending in 67", "a…@example.com": never the whole number. */
	sentTo: string;
	sentAt: number;
	/** Where to go once the code is confirmed (already checked to be a path on this site). */
	next: string;
	/** An admin signing up: the account is only made once the code shows the phone is theirs. */
	signupHash?: string;
};

export type Session = {
	/** Public id, for the lists on /account and /admin. Not the token, and not its hash. */
	id: string;
	tokenHash: string;
	state: 'active' | 'code';
	/** Absent only for an admin's sign-up that waits for its code. */
	accountId?: string;
	email: string;
	createdAt: number;
	lastSeenAt: number;
	/** The browser, in a few words, so a person can tell their sessions apart. */
	device: string;
	/** Set once a team member has confirmed a code in this session. */
	secondFactor?: boolean;
	code?: PendingCode;
};

type Sessions = { sessions: Session[] };

export const sessionsFile = new JsonFile<Sessions>('sessions.json', () => ({ sessions: [] }), 'reset');

const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url');
const newToken = () => randomBytes(32).toString('base64url');

export function expiresAt(session: Session): number {
	return session.state === 'code' ? session.createdAt + CODE_MS : session.lastSeenAt + IDLE_MS;
}

const alive = (session: Session, now: number) => expiresAt(session) > now;

/** "Chrome on macOS" from a User-Agent header. Only for telling sessions apart, never for decisions. */
export function deviceName(userAgent: string | null | undefined): string {
	const ua = userAgent ?? '';
	const browser = /Edg\//.test(ua)
		? 'Edge'
		: /Firefox\//.test(ua)
			? 'Firefox'
			: /Chrome\//.test(ua)
				? 'Chrome'
				: /Safari\//.test(ua)
					? 'Safari'
					: /curl|node|undici/i.test(ua)
						? 'A script'
						: 'A browser';
	const system = /iPhone|iPad/.test(ua)
		? 'iOS'
		: /Android/.test(ua)
			? 'Android'
			: /Mac OS X|Macintosh/.test(ua)
				? 'macOS'
				: /Windows/.test(ua)
					? 'Windows'
					: /Linux/.test(ua)
						? 'Linux'
						: '';
	return system ? `${browser} on ${system}` : browser;
}

export type NewSession = Pick<Session, 'state' | 'accountId' | 'email' | 'device' | 'code' | 'secondFactor'>;

/** Makes a session and returns its token, which exists nowhere else: it goes into the cookie only. */
export async function createSession(input: NewSession): Promise<{ token: string; session: Session }> {
	const token = newToken();
	const now = Date.now();
	const session: Session = { ...input, id: newId(), tokenHash: hashToken(token), createdAt: now, lastSeenAt: now };
	await sessionsFile.update((all) => {
		all.sessions = all.sessions.filter((entry) => alive(entry, now));
		all.sessions.push(session);
	});
	return { token, session };
}

/**
 * The live session for a cookie's token; ended and run-out ones are undefined. Its last use is
 * noted every few minutes, and `renewed` then says the cookie should be sent again with a fresh
 * lifetime, so it does not run out in the browser while it is still in use.
 */
export async function sessionFromToken(token: string | undefined): Promise<{ session: Session; renewed: boolean } | undefined> {
	if (!token || token.length > 100) return undefined;
	const tokenHash = hashToken(token);
	const now = Date.now();
	const found = (await sessionsFile.read()).sessions.find((entry) => entry.tokenHash === tokenHash);
	if (!found || !alive(found, now)) return undefined;
	if (found.state !== 'active' || now - found.lastSeenAt <= TOUCH_MS) return { session: found, renewed: false };
	await sessionsFile.update((all) => {
		const stored = all.sessions.find((entry) => entry.id === found.id);
		if (stored) stored.lastSeenAt = now;
	});
	return { session: { ...found, lastSeenAt: now }, renewed: true };
}

export async function sessionById(id: string): Promise<Session | undefined> {
	const now = Date.now();
	return (await sessionsFile.read()).sessions.find((entry) => entry.id === id && alive(entry, now));
}

/** An account's live sessions that are past the password and any code, newest use first. */
export async function sessionsOf(accountId: string): Promise<Session[]> {
	const now = Date.now();
	return (await sessionsFile.read()).sessions
		.filter((entry) => entry.accountId === accountId && entry.state === 'active' && alive(entry, now))
		.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

export async function endSession(id: string): Promise<void> {
	await sessionsFile.update((all) => {
		all.sessions = all.sessions.filter((entry) => entry.id !== id);
	});
}

/** Ends every session of an account, waiting ones included; `except` keeps one (the one in use). Returns how many ended. */
export async function endSessionsOf(accountId: string, except?: string): Promise<number> {
	return sessionsFile.update((all) => {
		const before = all.sessions.length;
		all.sessions = all.sessions.filter((entry) => entry.accountId !== accountId || entry.id === except);
		return before - all.sessions.length;
	});
}

export async function setPendingCode(id: string, code: PendingCode): Promise<void> {
	await sessionsFile.update((all) => {
		const stored = all.sessions.find((entry) => entry.id === id);
		if (stored) stored.code = code;
	});
}

/**
 * The code was confirmed: the waiting session becomes a full one, under a new token. Returns the
 * new token, or undefined if the session ended meanwhile.
 */
export async function completeSession(id: string, accountId: string): Promise<string | undefined> {
	const token = newToken();
	const now = Date.now();
	const done = await sessionsFile.update((all) => {
		const stored = all.sessions.find((entry) => entry.id === id && entry.state === 'code' && alive(entry, now));
		if (!stored) return false;
		Object.assign(stored, { tokenHash: hashToken(token), state: 'active', accountId, secondFactor: true, lastSeenAt: now });
		delete stored.code;
		return true;
	});
	return done ? token : undefined;
}

export function setSessionCookie(cookies: Cookies, url: URL, token: string, state: Session['state']): void {
	cookies.set(COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: Math.floor((state === 'code' ? CODE_MS : IDLE_MS) / 1000)
	});
}

export function clearSessionCookie(cookies: Cookies, url: URL): void {
	cookies.delete(COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:' });
}
