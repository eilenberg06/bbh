import { error, redirect, type Cookies } from '@sveltejs/kit';
import { accountById } from './accounts.ts';
import { isAdminEmail } from './config.ts';
import { COOKIE, sessionFromToken, setSessionCookie, type Session } from './sessions.ts';

/**
 * Who is asking: the session of a request, read once per request in `hooks.server.ts`, and the
 * helpers the pages that need someone signed in call (`requireUser`, `requireAdmin`). Nothing here
 * guards a route by itself: each page or endpoint that needs it asks.
 */

/** `bypass` marks the dev server's sign-in bypass (`dev-bypass.ts`), never a real session. */
export type User = { id: string; email: string; admin: boolean; bypass?: true };

/** What the hook puts into `event.locals`. */
export async function readSession(cookies: Cookies, url: URL): Promise<{ user: User | null; session: Session | null }> {
	const found = await sessionFromToken(cookies.get(COOKIE));
	if (!found) return { user: null, session: null };
	const { session, renewed } = found;
	if (renewed) setSessionCookie(cookies, url, cookies.get(COOKIE)!, session.state);
	if (session.state !== 'active' || !session.accountId) return { user: null, session };
	const account = await accountById(session.accountId);
	if (!account) return { user: null, session: null };
	// Admin by configuration *and* by a code confirmed in this very session.
	const admin = isAdminEmail(account.email) && session.secondFactor === true;
	return { user: { id: account.id, email: account.email, admin }, session };
}

const AUTH_PAGES = /^\/(signin|signup|signout)(\/|$)/;

/**
 * A `next` address that is safe to send someone to after signing in: a path on this site, or the
 * fallback. Full addresses, `//other.site`, backslashes and control characters all fall back, so no
 * value from a link can send a person somewhere else.
 */
export function safeNext(value: string | null | undefined, fallback = '/'): string {
	if (!value || value.length > 2000) return fallback;
	if (!value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
	try {
		const base = 'http://this.site';
		const url = new URL(value, base);
		if (url.origin !== base || AUTH_PAGES.test(url.pathname)) return fallback;
		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return fallback;
	}
}

/** The address of a request without the form action part (`?/name`), to come back to after signing in. */
export function hereOf(url: URL): string {
	const params = new URLSearchParams([...url.searchParams].filter(([key]) => !key.startsWith('/')));
	const query = params.size ? `?${params}` : '';
	return `${url.pathname}${query}`;
}

export const signInAddress = (next: string) => `/signin?next=${encodeURIComponent(safeNext(next))}`;

type Event = { locals: App.Locals; url: URL };

/** The signed-in person, or a redirect to sign-in that comes back here afterwards. */
export function requireUser(event: Event): User {
	if (event.locals.user) return event.locals.user;
	redirect(303, signInAddress(hereOf(event.url)));
}

/**
 * The signed-in person, for an endpoint a page calls with `fetch`: someone not signed in gets 401
 * (a redirect to the sign-in page would only confuse the script that called).
 */
export function requireSignedIn(event: { locals: App.Locals }): User {
	if (event.locals.user) return event.locals.user;
	error(401, 'Sign in first.');
}

/**
 * A member of our team who has confirmed a code in this session. Anyone else signed in is refused
 * with 403; someone not signed in is sent to sign in first.
 */
export function requireAdmin(event: Event): User {
	const user = requireUser(event);
	if (user.admin) return user;
	if (isAdminEmail(user.email))
		error(403, 'Your email was added to the team list after you signed in. Sign out and sign in again to confirm it with a code.');
	error(403, 'This page is for the team that runs this studio.');
}
