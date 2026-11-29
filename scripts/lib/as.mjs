// For scripts run by scripts/with-server.mjs: requests to a brand, signed in. Brand routes live
// under $BRAND_URL (`demo`) and $BRAND2_URL (`other`) and answer only to someone let in; these
// helpers send $AUTH_COOKIE (one of our team) unless told to send another cookie, or none.
//
//   import { act, brandFetch, json } from './scripts/lib/as.mjs';
//   const state = await json(await brandFetch('/studio/api/state'));
//   const reply = await act('set_strategy', { ... });              // on demo
//   const other = await act('get_brand', {}, { brand: process.env.BRAND2_URL });
//   const anonymous = await brandFetch('/studio', { cookie: null, redirect: 'manual' });

export const BASE_URL = process.env.BASE_URL;
export const BRAND_URL = process.env.BRAND_URL;
export const BRAND2_URL = process.env.BRAND2_URL;
export const AUTH_COOKIE = process.env.AUTH_COOKIE;

if (!BASE_URL || !BRAND_URL || !AUTH_COOKIE) throw new Error('Run this through scripts/with-server.mjs: BASE_URL, BRAND_URL and AUTH_COOKIE are not set.');

/**
 * `fetch` with a cookie: `as.cookie` (default $AUTH_COOKIE; `null` for an anonymous request).
 * A relative address is taken from `as.brand` (default $BRAND_URL).
 */
export function asFetch(address, init = {}) {
	const { cookie = AUTH_COOKIE, brand = BRAND_URL, ...rest } = init;
	const url = /^https?:/.test(address) ? address : `${brand}${address}`;
	const headers = new Headers(rest.headers);
	if (cookie) headers.set('cookie', cookie);
	// A change sent with a session must come from this site: say so, as a browser would.
	if (rest.method && !/^(GET|HEAD)$/i.test(rest.method) && !headers.has('origin')) headers.set('origin', new URL(url).origin);
	return fetch(url, { ...rest, headers });
}

/** A request to a path of a brand (default `demo`): `brandFetch('/kit')`. */
export const brandFetch = (path, init = {}) => asFetch(path, init);

/** The body as JSON, or an error that says what came back instead. */
export async function json(response) {
	const text = await response.text();
	if (!response.ok) throw new Error(`${response.status} ${response.url}: ${text.slice(0, 300)}`);
	try {
		return JSON.parse(text);
	} catch {
		throw new Error(`Not JSON from ${response.url}: ${text.slice(0, 300)}`);
	}
}

/**
 * Calls a tool on a brand through the studio (`POST <brand>/studio/api/act`) and returns
 * `{ text, isError, files, state }`. `options.brand` picks the brand, `options.cookie` the cookie.
 */
export async function act(tool, input = {}, options = {}) {
	return json(
		await asFetch('/studio/api/act', {
			...options,
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ tool, input })
		})
	);
}

/** The studio's state of a brand (`<brand>/studio/api/state`). */
export const studioState = async (options = {}) => json(await asFetch('/studio/api/state', options));
