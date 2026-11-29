import { randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { createAccount, findAccount } from './accounts.ts';
import { looksLikeEmail, normalizeEmail } from './config.ts';
import type { User } from './guard.ts';

/**
 * The sign-in bypass for working on the product locally: with `DEV_AUTH_BYPASS=1` (or an email)
 * in `.env`, `npm run dev` treats every visitor as one of our team, with no password, invite or
 * code. Only under the dev server: the hook passes SvelteKit's `dev`, which a build compiles to
 * false, so the setting does nothing on a host. A real session still wins, so signing in can be
 * tried; `?signedout=1` turns the bypass off for one browser (a cookie for the browser's session)
 * to look at the product signed out, `?signedout=0` turns it back on.
 */

export const DEV_OUT_COOKIE = 'bbh_dev_out';
export const DEV_EMAIL = 'dev@localhost';

/** The email the setting names, or undefined when it is off. `1` (or `true`, `yes`) is `dev@localhost`. */
export function bypassEmail(value: string | undefined): string | undefined {
	const text = value?.trim();
	if (!text || /^(0|false|no|off)$/i.test(text)) return undefined;
	if (/^(1|true|yes|on)$/i.test(text)) return DEV_EMAIL;
	const email = normalizeEmail(text);
	// `dev@localhost` has no dot after the @, so it is let through by name.
	return looksLikeEmail(email) || /^[^\s@:,]+@localhost$/.test(email) ? email : DEV_EMAIL;
}

/** The bypass's account, made on first use (with a password nobody can type), so lists and "created by" work. */
async function accountFor(email: string): Promise<string> {
	const found = await findAccount(email);
	if (found) return found.id;
	const made = await createAccount(email, { hash: `bypass$${randomBytes(16).toString('base64url')}` });
	if (made.ok) return made.account.id;
	const again = await findAccount(email);
	if (!again) throw new Error(`The dev sign-in bypass could not make the account ${email}: ${made.message}`);
	return again.id;
}

/**
 * The visitor as the bypass sees them: the admin it names, or null when it is off (in a build, by
 * setting, or for a browser that asked to be signed out). Reads and sets the `signedout` switch.
 */
export async function bypassUser(input: { dev: boolean; setting: string | undefined; cookies: Cookies; url: URL }): Promise<User | null> {
	if (!input.dev) return null;
	const email = bypassEmail(input.setting);
	if (!email) return null;
	const asked = input.url.searchParams.get('signedout');
	if (asked === '1') input.cookies.set(DEV_OUT_COOKIE, '1', { path: '/', httpOnly: true, sameSite: 'lax', secure: false });
	if (asked === '0') input.cookies.delete(DEV_OUT_COOKIE, { path: '/' });
	const out = asked === '1' || (asked !== '0' && input.cookies.get(DEV_OUT_COOKIE) === '1');
	if (out) return null;
	return { id: await accountFor(email), email, admin: true, bypass: true };
}
