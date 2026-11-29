// Opening the address a capture starts from, with one more try where that is likely to help.
// Many sites drop a first connection (a cold edge, a strict firewall), and many serve only one of
// "example.com" and "www.example.com". So when the start address is cut off (and only then: a
// refusal, a missing page, a bad certificate or a timeout is an answer and stands), it is tried
// once more after a short pause, and then once under the other of the two names. Every try goes
// through the same checks as the first, because it is made by the same function.

/** The browser's and Node's words for a connection that was cut before an answer came. */
export const CUT_OFF = /ERR_CONNECTION_(RESET|CLOSED)|ERR_EMPTY_RESPONSE|ECONNRESET|socket hang up/;

/** What is said when the site cut the connection: the reason, and what the person can do. */
export const CUT_OFF_REASON = 'the site closed the connection';
export const CUT_OFF_ADVICE = "It may turn away automated visitors; try the www address, or add the brand's material as files";

/** The wait before the second try. */
export const PAUSE_MS = 1500;

/**
 * The same address under the other of a site's two usual names: "www." taken off, or put in
 * front of a bare domain. A name that is neither (a subdomain such as shop.example.com, an IP
 * address, a single word) has no other form.
 */
export function otherForm(address: string): string | undefined {
	let url: URL;
	try {
		url = new URL(address);
	} catch {
		return undefined;
	}
	const host = url.hostname;
	if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) || /^[\d.]+$/.test(host)) return undefined;
	const labels = host.split('.');
	if (labels[0].toLowerCase() === 'www') {
		if (labels.length < 3) return undefined;
		url.hostname = labels.slice(1).join('.');
		return url.href;
	}
	// A bare domain has two parts, or three where the ending is a pair such as co.uk or com.au.
	const pairEnding = labels.length === 3 && labels[2].length === 2 && labels[1].length <= 3;
	if (labels.length !== 2 && !pairEnding) return undefined;
	url.hostname = `www.${host}`;
	return url.href;
}

export interface StartRead<T> {
	page: T;
	/** The address that was read: the one given, or its other form. */
	url: string;
	/** Set when the other form was read: the address given, which cut the connection. */
	insteadOf?: string;
}

/**
 * Reads the start address with `read`. A cut connection gets a second try after `pause`, then one
 * try of the other form; `mayRetry` says whether there is still time for another try. When none
 * works, the first failure is thrown: it is about the address the person gave.
 */
export async function readStart<T>(
	address: string,
	read: (url: string) => Promise<T>,
	{ pause = PAUSE_MS, wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)), mayRetry = () => true }: { pause?: number; wait?: (ms: number) => Promise<void>; mayRetry?: () => boolean } = {}
): Promise<StartRead<T>> {
	const cut = (e: unknown) => CUT_OFF.test(e instanceof Error ? e.message : String(e));
	let first: unknown;
	try {
		return { page: await read(address), url: address };
	} catch (e) {
		if (!cut(e) || !mayRetry()) throw e;
		first = e;
	}
	await wait(pause);
	try {
		return { page: await read(address), url: address };
	} catch (e) {
		if (!cut(e)) throw e;
	}
	const other = otherForm(address);
	if (!other || !mayRetry()) throw first;
	try {
		return { page: await read(other), url: other, insteadOf: address };
	} catch {
		throw first;
	}
}
