// Part 6, the front door: signed out, `/` answers and names no brand (and is no longer the voice
// logo page, which moves to /voice); the voice page's endpoints refuse someone not signed in; a
// brand route without a brand's prefix answers 404, signed in or not, the keyless MCP endpoints
// included.
import { get, names } from './lib.mjs';

/** Brand routes that must not exist without a prefix (any brand route would do; these are the ones people type). */
export const UNPREFIXED = ['/studio', '/studio/api/state', '/kit', '/kit/colors', '/brand', '/brand/export/brand.json', '/llms.txt', '/start', '/capture', '/team', '/sources/x/y.png'];

/** The voice page's endpoints, each with a request that would spend nothing even if it got through. */
const VOICE_API = [
	{ path: '/api/chat', method: 'POST', body: '{}' },
	{ path: '/api/logo', method: 'POST', body: '{}' },
	{ path: '/api/animate', method: 'POST', body: '{}' },
	{ path: '/api/gradium-token', method: 'GET' }
];

/** Whether an answer turns someone away: 401 or 403, or a redirect to sign in. */
export function refuses(response) {
	if (response.status === 401 || response.status === 403) return true;
	const location = response.headers.get('location') ?? '';
	return response.status >= 300 && response.status < 400 && /\/signin\b/.test(location);
}

export async function door({ base, cookie, brandNames, brandPrefixes }, results) {
	const home = await get(`${base}/`);
	const html = await home.text();
	results.add('/ signed out', 'answers', home.status === 200, `HTTP ${home.status}`);
	for (const name of brandNames) results.add('/ signed out', `does not name "${name}"`, !names(html, name), names(html, name) ? 'the front door names a brand' : '');
	for (const prefix of brandPrefixes)
		results.add('/ signed out', `does not link into ${prefix}`, !html.includes(`${prefix}/`) && !html.includes(`"${prefix}"`), html.includes(prefix) ? 'the front door links into a brand' : '');
	const voice = /<h1>\s*Logo generator\s*<\/h1>/.test(html);
	results.add('/ signed out', 'is not the voice logo page', !voice, voice ? 'the voice logo page is still at /' : '');

	for (const { path, method, body } of VOICE_API) {
		const response = await get(`${base}${path}`, { method, body, headers: body ? { 'content-type': 'application/json' } : {} });
		await response.body?.cancel().catch(() => {});
		results.add(`${method} ${path} signed out`, 'refuses', refuses(response), `HTTP ${response.status}${response.headers.get('location') ? ` to ${response.headers.get('location')}` : ''}`);
	}

	for (const who of [
		{ label: 'signed out', cookie: undefined },
		{ label: 'admin', cookie }
	])
		for (const path of UNPREFIXED) {
			const response = await get(`${base}${path}`, { cookie: who.cookie });
			await response.body?.cancel().catch(() => {});
			results.add(`${path} (${who.label})`, 'answers 404 without a prefix', response.status === 404, `HTTP ${response.status}`);
		}
	for (const path of ['/mcp', '/mcp/build']) {
		const response = await get(`${base}${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check-brands', version: '1' } } })
		});
		await response.body?.cancel().catch(() => {});
		results.add(`POST ${path} (no key)`, 'answers 404', response.status === 404, `HTTP ${response.status}`);
	}
}
