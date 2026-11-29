/**
 * Small helpers shared by the account pages (/signup, /signin, /signout, /account, /admin).
 */

/** An address as the server's `event.url` and the page's read-only `page.url` both have it. */
type Address = { pathname: string; searchParams: Iterable<[string, string]> & { get(name: string): string | null } };

/** Light unless the address says `?mode=dark`, as on /start. */
export type Mode = 'light' | 'dark';
export const modeOf = (url: Address): Mode => (url.searchParams.get('mode') === 'dark' ? 'dark' : 'light');

/** The address's own query (`next`, `mode`), without any form action key (`?/name`). */
function keptParams(url: Address, change: Record<string, string | null> = {}): URLSearchParams {
	const params = new URLSearchParams([...url.searchParams].filter(([key]) => !key.startsWith('/')));
	for (const [key, value] of Object.entries(change)) {
		if (value === null) params.delete(key);
		else params.set(key, value);
	}
	return params;
}

/**
 * The `action` of a form that posts to the named form action of this page and keeps `next` and
 * `mode`, so a refused post renders the page in the same mode and a sign-in still goes on to the
 * page that asked for it.
 */
export function actionOf(url: Address, name: string): string {
	const rest = keptParams(url).toString();
	return `?/${name}${rest ? `&${rest}` : ''}`;
}

/** Another address with this page's `next` and `mode` carried over. */
export function withParams(url: Address, path: string, change: Record<string, string | null> = {}): string {
	const query = keptParams(url, change).toString();
	return query ? `${path}?${query}` : path;
}

/**
 * Whether a page after a form must be loaded afresh rather than in place: the voice page has a
 * look of its own, and arriving there in place would keep the styled pages' stylesheet on it.
 */
export function loadsAfresh(location: string): boolean {
	try {
		return /^\/voice(\/|$)/.test(new URL(location, 'http://this.site').pathname);
	} catch {
		return false;
	}
}
