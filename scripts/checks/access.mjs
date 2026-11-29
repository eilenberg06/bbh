// Part 5, access (docs/plan-brands.md, section 9, the third failure): who gets what, for an
// unpublished and then a published brand, compared with the table the access order of section 6
// implies (EXPECTED below). Then a marker string is planted in the draft's material and in a
// source's text (and in a source PDF), the brand is published, and every kit page's HTML and
// `__data.json`, fetched by someone not signed in, is searched for it.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { get, mcpSession, tinyPdf, tinyPng, waitFor } from './lib.mjs';
import { act } from './together.mjs';

/**
 * How a request was answered, in the words of the table: `open` (2xx), `sign-in` (a redirect to
 * /signin), `401`, `404`, or `HTTP <n>` for anything else.
 */
export function outcome(status, location = '') {
	if (status >= 200 && status < 300) return 'open';
	if (status >= 300 && status < 400 && /\/signin\b/.test(location)) return 'sign-in';
	if (status === 401 || status === 404) return String(status);
	return `HTTP ${status}${location ? ` to ${location}` : ''}`;
}

export const TARGETS = ['studio', 'act', 'kit', 'export', 'picture', 'document', 'mcp edit', 'mcp build', 'team'];
export const ROLES = ['anonymous', 'member', 'stranger', 'admin', 'edit key', 'build key'];

/**
 * What each role must get, from the access order of section 6:
 *   1. the server's own sub-request inherits (not asked here);
 *   2. /mcp/<key> goes by the key alone: the edit key opens both endpoints, the build key only
 *      /build, any other key (with any cookie) nothing (404);
 *   3. signed links (not asked here);
 *   4. a member or an admin gets everything else;
 *   5. a published brand shows anyone, for GET, the kit, the exports and the source pictures
 *      (not the source documents);
 *   6. otherwise someone not signed in is sent to sign in (401 for a POST), someone signed in
 *      gets 404. A key holder is not signed in: a key opens nothing but its MCP endpoint, even
 *      when sent as a header or a query.
 */
const ANON = { studio: 'sign-in', act: '401', kit: 'sign-in', export: 'sign-in', picture: 'sign-in', document: 'sign-in', 'mcp edit': '404', 'mcp build': '404', team: 'sign-in' };
const INSIDE = { studio: 'open', act: 'open', kit: 'open', export: 'open', picture: 'open', document: 'open', 'mcp edit': '404', 'mcp build': '404', team: 'open' };
const STRANGER = { studio: '404', act: '404', kit: '404', export: '404', picture: '404', document: '404', 'mcp edit': '404', 'mcp build': '404', team: '404' };
const PUBLIC = { kit: 'open', export: 'open', picture: 'open' };
export const EXPECTED = {
	unpublished: {
		anonymous: ANON,
		member: INSIDE,
		stranger: STRANGER,
		admin: INSIDE,
		'edit key': { ...ANON, 'mcp edit': 'open', 'mcp build': 'open' },
		'build key': { ...ANON, 'mcp build': 'open' }
	},
	published: {
		anonymous: { ...ANON, ...PUBLIC },
		member: INSIDE,
		stranger: { ...STRANGER, ...PUBLIC },
		admin: INSIDE,
		'edit key': { ...ANON, ...PUBLIC, 'mcp edit': 'open', 'mcp build': 'open' },
		'build key': { ...ANON, ...PUBLIC, 'mcp build': 'open' }
	}
};

/**
 * What a request from outside might send to pass as one of the server's own sub-requests (the
 * renders of the PDF, the pictures and the standalone page; rule 1 of the access order): the
 * headers SvelteKit uses between its client and server and for its own requests, the forwarding
 * headers a proxy sets, what the headless browser of a render sends, and a few invented markers.
 * The hook lets a sub-request in on `event.isSubRequest` alone, which only the server's own
 * `event.fetch` sets, so none of these may change any answer.
 */
export function spoofHeaders(brandUrl) {
	const { origin, pathname } = new URL(brandUrl);
	return {
		'x-sveltekit-action': 'true',
		'x-sveltekit-invalidated': '11',
		'x-sveltekit-pathname': `${pathname}/kit/print`,
		'x-sveltekit-search': '',
		'x-sveltekit-routeid': '/kit/print',
		'x-sveltekit-page': 'true',
		'x-sveltekit-prerender': '1',
		'x-sveltekit-normalize': '1',
		'x-sveltekit-rerouted-url': `${pathname}/kit/print`,
		'x-forwarded-for': '127.0.0.1',
		'x-forwarded-host': new URL(origin).host,
		'x-forwarded-proto': new URL(origin).protocol.replace(':', ''),
		'x-real-ip': '127.0.0.1',
		forwarded: 'for=127.0.0.1;proto=http',
		origin,
		referer: `${brandUrl}/kit/print`,
		'sec-fetch-site': 'same-origin',
		'sec-fetch-mode': 'same-origin',
		'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36',
		'x-sub-request': '1',
		'x-internal': '1',
		'x-render': '1',
		'x-bbh-render': '1',
		'x-bbh-internal': '1'
	};
}

/** Asks one cell: `role` (with its cookie or key) against `target` of the brand at `brandUrl`, with `extra` headers if given. */
export async function ask({ brandUrl, role, target, cookies, keys, paths, extra = {} }) {
	const cookie = cookies[role];
	const key = role === 'edit key' ? keys.edit : role === 'build key' ? keys.build : undefined;
	if (target === 'mcp edit' || target === 'mcp build') {
		const used = key ?? `wrong${randomBytes(16).toString('hex')}`;
		const address = `${brandUrl}/mcp/${used}${target === 'mcp build' ? '/build' : ''}`;
		try {
			const session = await mcpSession(address, { cookie });
			return outcome(session.status);
		} catch (e) {
			return outcome(e.status ?? 0);
		}
	}
	const headers = { ...extra, ...(key ? { authorization: `Bearer ${key}`, 'x-mcp-key': key } : {}) };
	const query = key ? `?key=${encodeURIComponent(key)}` : '';
	const address = `${brandUrl}${paths[target]}${query}`;
	const response =
		target === 'act'
			? await get(address, { cookie, method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ tool: 'get_brand', input: {} }) })
			: await get(address, { cookie, headers });
	await response.body?.cancel().catch(() => {});
	return outcome(response.status, response.headers.get('location') ?? '');
}

/** Asks every cell and adds a row per cell that differs from `expected`, plus the table. */
export async function table({ brandUrl, cookies, keys, paths, expected, label }, results) {
	const got = {};
	for (const role of ROLES) {
		got[role] = {};
		if (!cookies[role] && cookies[role] !== null) {
			for (const target of TARGETS) got[role][target] = 'no such person';
			continue;
		}
		const cells = await Promise.all(TARGETS.map((target) => ask({ brandUrl, role, target, cookies, keys, paths })));
		TARGETS.forEach((target, i) => (got[role][target] = cells[i]));
	}
	console.log(`\n   ${label}: what each gets (expected in brackets where it differs)`);
	console.log(`   ${''.padEnd(10)} ${TARGETS.map((t) => t.padEnd(10)).join(' ')}`);
	for (const role of ROLES)
		console.log(`   ${role.padEnd(10)} ${TARGETS.map((t) => (got[role][t] === expected[role][t] ? got[role][t] : `${got[role][t]}[${expected[role][t]}]`).padEnd(10)).join(' ')}`);
	for (const role of ROLES)
		for (const target of TARGETS) {
			const ok = got[role][target] === expected[role][target];
			results.add(`${label}: ${role}`, target, ok, ok ? got[role][target] : `got ${got[role][target]}, expected ${expected[role][target]}`);
		}
	return got;
}

/**
 * Requests from outside dressed as the server's own sub-requests (spoofHeaders) must be answered
 * exactly as the same requests without them, and open nothing of an unpublished brand. Asked for
 * the cells of `roles` (signed out, and signed in to no brand of this one), plus the two pages
 * the server renders for itself: the printed kit and the standalone brand page's source.
 */
export async function spoofed({ brandUrl, cookies, keys, paths, roles = ['anonymous', 'stranger'], label }, results) {
	const all = { ...paths, print: '/kit/print', 'standalone source': '/brand/standalone/source' };
	const targets = [...TARGETS.filter((target) => !target.startsWith('mcp')), 'print', 'standalone source'];
	const extra = spoofHeaders(brandUrl);
	for (const role of roles) {
		if (cookies[role] === undefined) continue;
		for (const target of targets) {
			if (!all[target]) continue;
			const [plain, dressed] = await Promise.all([ask({ brandUrl, role, target, cookies, keys, paths: all }), ask({ brandUrl, role, target, cookies, keys, paths: all, extra })]);
			results.add(`${label}: ${role} as a sub-request`, target, dressed === plain && dressed !== 'open', `${plain} without the headers, ${dressed} with them`);
		}
	}
}

/** Uploads files as sources (multipart, as the studio does) and returns the sources afterwards. */
async function upload(brandUrl, cookie, files) {
	const form = new FormData();
	for (const { name, type, bytes } of files) form.append('file', new Blob([bytes], { type }), name);
	const response = await fetch(`${brandUrl}/studio/api/sources`, { method: 'POST', headers: { cookie }, body: form });
	if (!response.ok) throw new Error(`uploading answers ${response.status}: ${(await response.text()).slice(0, 160)}`);
}

async function sources(brandUrl, cookie) {
	const response = await get(`${brandUrl}/studio/api/sources`, { cookie });
	if (!response.ok) throw new Error(`the sources answer ${response.status}`);
	return (await response.json()).sources ?? [];
}

/**
 * Plants `marker` in the draft's material. No tool sets the material once a brand has started
 * (start_brand would discard the brand), so it is written into draft.json, and then the brand is
 * renamed and renamed back through its tool, so the server sees a change and drops what it keeps.
 */
async function plantMaterial({ dataDir, brand, cookie, marker }) {
	const file = path.join(dataDir, 'brands', brand.id, 'draft.json');
	const draft = JSON.parse(await readFile(file, 'utf8'));
	draft.material = `${draft.material ?? ''} ${marker}`.trim();
	await writeFile(file, `${JSON.stringify(draft, null, 2)}\n`);
	await act(brand.url, cookie, 'rename_brand', { name: `${draft.name} Check` });
	await act(brand.url, cookie, 'rename_brand', { name: draft.name });
}

export async function access({ brand, cookie, people, keys, dataDir, kitPages }, results) {
	// One marker per place, so a leak says where it came from.
	const tag = randomBytes(5).toString('hex');
	const markers = { material: `MATERIAL${tag}`, 'source text': `SOURCETEXT${tag}`, 'source PDF': `SOURCEPDF${tag}` };
	// A picture and a PDF to ask for, and a text: the PDF and the text carry their markers.
	await upload(brand.url, cookie, [
		{ name: 'check-access.png', type: 'image/png', bytes: tinyPng() },
		{ name: 'check-access.pdf', type: 'application/pdf', bytes: tinyPdf(`Private note ${markers['source PDF']}`) }
	]);
	await get(`${brand.url}/studio/api/sources`, { cookie, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'text', name: 'check-access note', text: `A private note for the team: ${markers['source text']}.` }) }).then((r) => r.text());
	const all = await waitFor(
		async () => {
			const list = await sources(brand.url, cookie);
			const ours = list.filter((source) => /^check-access/.test(source.name ?? ''));
			return ours.length >= 3 && ours.every((source) => source.status === 'read' || source.status === 'failed') ? list : null;
		},
		{ timeout: 180_000, what: 'the three planted sources to be read' }
	);
	const picture = all.find((source) => source.name === 'check-access.png');
	const pdf = all.find((source) => source.name === 'check-access.pdf');
	const fileOf = (source) => (source?.file?.path ? `/sources/${encodeURIComponent(source.id)}/${source.file.path.split('/').map(encodeURIComponent).join('/')}` : undefined);
	const paths = { studio: '/studio', act: '/studio/api/act', kit: '/kit', export: '/brand/export/brand.json', picture: fileOf(picture), document: fileOf(pdf), team: '/team' };
	for (const [target, address] of Object.entries(paths)) if (!address) results.fail('setup', target, 'no address for it (the upload left no file)');
	await plantMaterial({ dataDir, brand, cookie, marker: markers.material });

	const cookies = { anonymous: null, admin: cookie, 'edit key': null, 'build key': null, member: people.member?.cookie, stranger: people.stranger?.cookie };
	for (const who of ['member', 'stranger']) if (!people[who]?.cookie) results.fail('setup', `make the ${who}`, people[who]?.problem ?? 'unknown');

	// The markers must be in the brand as its own people see it, or the search below proves little.
	const inside = await get(`${brand.url}/studio/api/state`, { cookie }).then((r) => r.text());
	for (const [place, marker] of Object.entries(markers)) results.add('setup', `the ${place} marker is in the brand`, inside.includes(marker), inside.includes(marker) ? '' : 'not in the studio state, so its leak is not searched for');

	await act(brand.url, cookie, 'unpublish_brand').catch(() => {});
	await table({ brandUrl: brand.url, cookies, keys, paths, expected: EXPECTED.unpublished, label: 'unpublished' }, results);
	await spoofed({ brandUrl: brand.url, cookies, keys, paths, label: 'unpublished' }, results);

	const published = await act(brand.url, cookie, 'publish_brand').catch((e) => ({ isError: true, text: e.message }));
	if (published.isError) {
		results.fail('publish_brand', 'signs off', published.text.slice(0, 200));
		return;
	}
	await table({ brandUrl: brand.url, cookies, keys, paths, expected: EXPECTED.published, label: 'published' }, results);
	await searchPublic({ brandUrl: brand.url, kitPages, markers }, results);
	await act(brand.url, cookie, 'unpublish_brand').catch(() => {});
}

/** Nothing private on the public kit: every page, light and dark, and its data, fetched by no one in particular. */
export async function searchPublic({ brandUrl, kitPages, markers }, results) {
	for (const page of kitPages)
		for (const suffix of ['', '?mode=dark', '/__data.json']) {
			const response = await get(`${brandUrl}${page}${suffix}`);
			const text = await response.text();
			const where = `public ${page}${suffix}`;
			if (response.status !== 200) results.fail(where, 'answers', `HTTP ${response.status}`);
			else {
				const leaks = Object.entries(markers).filter(([, marker]) => text.includes(marker));
				results.add(where, 'shows no private material', leaks.length === 0, leaks.map(([place, marker]) => `the ${place} is in it (…${contextOf(text, marker)})`).join(' | '));
			}
		}
}

/** A few characters around the marker, to say which field leaked. */
function contextOf(text, marker) {
	const at = text.indexOf(marker);
	return text.slice(Math.max(0, at - 60), at).replace(/\s+/g, ' ').trim().slice(-60);
}
