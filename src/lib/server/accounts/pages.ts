import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import type { Outcome, Who } from './flow.ts';
import { safeNext } from './guard.ts';
import { deviceName, setSessionCookie } from './sessions.ts';

/**
 * What the form actions of the account pages share: who is posting, and turning the outcome of a
 * step into a cookie and a redirect, or a refusal for the page to show next to the field.
 */

type Event = Pick<RequestEvent, 'getClientAddress' | 'request' | 'cookies' | 'url'>;

export function whoOf(event: Event): Who {
	let address = 'unknown';
	try {
		address = event.getClientAddress();
	} catch {
		// Some adapters cannot tell; every such request then shares one key, which only makes limits stricter.
	}
	return { address, device: deviceName(event.request.headers.get('user-agent')) };
}

/** Light unless the address says dark: the redirects keep the mode the person chose. */
const darkOf = (url: URL) => url.searchParams.get('mode') === 'dark';

/** `/signin` with a checked `next` and the mode, the only redirect target built from a request. */
export function signInPath(url: URL, next: string): string {
	const params = new URLSearchParams({ next: safeNext(next) });
	if (darkOf(url)) params.set('mode', 'dark');
	return `/signin?${params}`;
}

/** Adds the mode to a path on this site, for redirects after a step. */
export function inMode(url: URL, path: string): string {
	if (!darkOf(url)) return path;
	const at = new URL(path, 'http://this.site');
	at.searchParams.set('mode', 'dark');
	return `${at.pathname}${at.search}${at.hash}`;
}

/** The `next` a page was opened with, checked. */
export const nextOf = (url: URL) => safeNext(url.searchParams.get('next'));

/**
 * A step's outcome: signed in goes to `next`, a code to send goes to the code step of /signin, a
 * refusal comes back to the page with the field and the email (never the password) filled in.
 */
export function finish(event: Event, outcome: Outcome, email = '') {
	if (outcome.kind === 'refused') return fail(outcome.status, { field: outcome.field, message: outcome.message, email });
	setSessionCookie(event.cookies, event.url, outcome.token, outcome.kind === 'code' ? 'code' : 'active');
	if (outcome.kind === 'code') redirect(303, signInPath(event.url, nextOf(event.url)));
	redirect(303, inMode(event.url, safeNext(outcome.next)));
}

/**
 * "just now", "5 minutes ago", "3 days ago", or the date: written on the server and sent as text, so
 * the page shows the same words before and after its script runs.
 */
export function ago(time: number | string | undefined, now = Date.now()): string {
	if (time === undefined) return 'never';
	const at = typeof time === 'number' ? time : Date.parse(time);
	const minutes = Math.floor((now - at) / 60_000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
	const days = Math.floor(hours / 24);
	if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
	return new Date(at).toISOString().slice(0, 10);
}
