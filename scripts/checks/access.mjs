// Part 5, access (docs/plan-brands.md, section 9, the third failure): who gets what, for an
// unpublished and then a published brand, compared with the table the access order of section 6
// implies (EXPECTED below). Then a marker string is planted in the draft's material and in a
// source's text (and in a source PDF), the brand is published, and every kit page's HTML and
// `__data.json`, fetched by someone not signed in, is searched for it.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { exportFiles, get, mcpSession, SCRIPT_ACCEPT, textsOf, tinyPdf, tinyPng, waitFor } from './lib.mjs';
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

export const TARGETS = ['studio', 'guide', 'act', 'kit', 'export', 'picture', 'document', 'mcp edit', 'mcp build', 'team'];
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
const ANON = { studio: 'sign-in', guide: 'sign-in', act: '401', kit: 'sign-in', export: 'sign-in', picture: 'sign-in', document: 'sign-in', 'mcp edit': '404', 'mcp build': '404', team: 'sign-in' };
const INSIDE = { studio: 'open', guide: 'open', act: 'open', kit: 'open', export: 'open', picture: 'open', document: 'open', 'mcp edit': '404', 'mcp build': '404', team: 'open' };
const STRANGER = { studio: '404', guide: '404', act: '404', kit: '404', export: '404', picture: '404', document: '404', 'mcp edit': '404', 'mcp build': '404', team: '404' };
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
	// Each request as a browser sends it: the pages, files and downloads as a navigation (`accept`
	// with text/html, so the anonymous are sent to sign in), the tool call as the studio's script
	// sends it (JSON, with this site's Origin; see `get`).
	const response =
		target === 'act'
			? await get(address, { cookie, method: 'POST', headers: { accept: SCRIPT_ACCEPT, ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ tool: 'get_brand', input: {} }) })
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
	const response = await fetch(`${brandUrl}/studio/api/sources`, { method: 'POST', headers: { cookie, origin: new URL(brandUrl).origin, accept: SCRIPT_ACCEPT }, body: form });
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
async function plantMaterial({ dataDir, brand, cookie, marker, competitor }) {
	const file = path.join(dataDir, 'brands', brand.id, 'draft.json');
	const draft = JSON.parse(await readFile(file, 'utf8'));
	draft.material = `${draft.material ?? ''} ${marker}`.trim();
	// A competitor is the team's own knowledge: the public kit and the exports leave them out.
	if (competitor) draft.strategy = { ...draft.strategy, competitors: [...(draft.strategy?.competitors ?? []), { name: competitor, colors: '', note: `Planted by the access check: ${competitor}.` }] };
	await writeFile(file, `${JSON.stringify(draft, null, 2)}\n`);
	await act(brand.url, cookie, 'rename_brand', { name: `${draft.name} Check` });
	await act(brand.url, cookie, 'rename_brand', { name: draft.name });
}

export async function access({ base, brand, cookie, people, keys, dataDir, kitPages, makeMember }, results) {
	// One marker per place, so a leak says where it came from.
	const tag = randomBytes(5).toString('hex');
	const markers = { material: `MATERIAL${tag}`, 'source text': `SOURCETEXT${tag}`, 'source PDF': `SOURCEPDF${tag}`, competitor: `Rivalwerk${tag}` };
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
	const paths = { studio: '/studio', guide: '/guide', act: '/studio/api/act', kit: '/kit', export: '/brand/export/brand.json', picture: fileOf(picture), document: fileOf(pdf), team: '/team' };
	for (const [target, address] of Object.entries(paths)) if (!address) results.fail('setup', target, 'no address for it (the upload left no file)');
	await plantMaterial({ dataDir, brand, cookie, marker: markers.material, competitor: markers.competitor });

	const cookies = { anonymous: null, admin: cookie, 'edit key': null, 'build key': null, member: people.member?.cookie, stranger: people.stranger?.cookie };
	for (const who of ['member', 'stranger']) if (!people[who]?.cookie) results.fail('setup', `make the ${who}`, people[who]?.problem ?? 'unknown');

	// The markers must be in the brand as its own people see it, or the search below proves little.
	const inside = await get(`${brand.url}/studio/api/state`, { cookie }).then((r) => r.text());
	for (const [place, marker] of Object.entries(markers)) results.add('setup', `the ${place} marker is in the brand`, inside.includes(marker), inside.includes(marker) ? '' : 'not in the studio state, so its leak is not searched for');

	await act(brand.url, cookie, 'unpublish_brand').catch(() => {});
	await table({ brandUrl: brand.url, cookies, keys, paths, expected: EXPECTED.unpublished, label: 'unpublished' }, results);
	await spoofed({ brandUrl: brand.url, cookies, keys, paths, label: 'unpublished' }, results);
	await refusals({ brandUrl: brand.url, cookie: cookies.member, paths }, results);
	await logoByAddress({ brandUrl: brand.url, cookies, published: false }, results);
	if (makeMember) await removedMember({ brandUrl: brand.url, cookie, makeMember }, results);
	await formerSlug({ brandUrl: brand.url, cookies }, results);

	// Signed off by a person's click, after the same request without a person over MCP was refused.
	if (!(await publishByPerson({ brandUrl: brand.url, keys, clicker: cookies.member ?? cookie }, results))) return;
	try {
		await table({ brandUrl: brand.url, cookies, keys, paths, expected: EXPECTED.published, label: 'published' }, results);
		await searchPublic({ brandUrl: brand.url, kitPages, markers }, results);
		await logoByAddress({ brandUrl: brand.url, cookies, published: true }, results);
		const listing = await act(brand.url, cookie, 'export_brand');
		await searchExports({ brandUrl: brand.url, files: exportFiles(listing.text, new URL(brand.url).origin, new URL(brand.url).pathname), markers }, results);
	} finally {
		await act(brand.url, cookie, 'unpublish_brand').catch(() => {});
	}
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

// ---------- what the hardening added ----------

/**
 * The two ways the server now tells requests apart, each proven by rows of its own, so the table
 * above (which sends what a browser sends) is not the only place they show:
 *   - a change sent with a session must come from this site: with another site's Origin, or with
 *     none (and no `Sec-Fetch-Site: same-origin`), it is 403 before anything else is asked; the
 *     same request with this site's Origin is let through;
 *   - someone not signed in who opens a page is sent to sign in (the table), a script asking the
 *     same (no `text/html` in `accept`) gets 401 with a small JSON body.
 * `cookie` is a member's session (`bbh_session`): the check is on that cookie.
 */
export async function refusals({ brandUrl, cookie, paths }, results) {
	const change = (headers, options = {}) =>
		get(`${brandUrl}${paths.act}`, { cookie, method: 'POST', ...options, headers: { accept: SCRIPT_ACCEPT, 'content-type': 'application/json', ...headers }, body: JSON.stringify({ tool: 'get_brand', input: {} }) });
	if (cookie) {
		for (const [label, headers, options] of [
			['from another site', { origin: 'https://elsewhere.example' }, {}],
			['with no Origin', {}, { origin: false }],
			['with no Origin, cross-site', { 'sec-fetch-site': 'cross-site' }, { origin: false }]
		]) {
			const response = await change(headers, options);
			await response.body?.cancel().catch(() => {});
			results.add(`a member's change ${label}`, 'refused (403)', response.status === 403, `HTTP ${response.status}`);
		}
		const own = await change({});
		await own.body?.cancel().catch(() => {});
		results.add("a member's change from this site", 'let through', own.status === 200, `HTTP ${own.status}`);
	} else results.fail("a member's change from another site", 'refused (403)', 'no member to send it as');
	for (const target of ['studio', 'guide', 'act', 'kit', 'team']) {
		const address = `${brandUrl}${paths[target]}`;
		const response =
			target === 'act'
				? await get(address, { method: 'POST', headers: { accept: SCRIPT_ACCEPT, 'content-type': 'application/json' }, body: '{}' })
				: await get(address, { headers: { accept: SCRIPT_ACCEPT } });
		const text = await response.text();
		let message;
		try {
			message = JSON.parse(text).message;
		} catch {}
		results.add(`anonymous script: ${target}`, '401 in JSON', response.status === 401 && typeof message === 'string', `HTTP ${response.status}: ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
	}
}

/** Asks for a page and says how it was answered, as `outcome` does, with where a 308 leads. */
async function pageOutcome(url, cookie, headers = {}) {
	const response = await get(url, { cookie, headers });
	await response.body?.cancel().catch(() => {});
	const location = response.headers.get('location') ?? '';
	if (response.status === 308) return `308 to ${new URL(location, url).pathname}`;
	return outcome(response.status, location);
}

/** Sends a form of the team page (`?/<action>`) as a browser without scripts would. */
function teamForm(brandUrl, cookie, action, fields) {
	return get(`${brandUrl}/team?/${action}`, { cookie, method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
}

/**
 * A former slug leads on (308) only for someone who may open the brand; anyone else gets what an
 * unknown slug gets: the anonymous are sent to sign in, a stranger gets 404. The slug is changed
 * on the team page, as a member would, asked for under the old one, and changed back.
 */
export async function formerSlug({ brandUrl, cookies }, results) {
	const { origin, pathname } = new URL(brandUrl);
	const old = pathname.split('/')[2];
	const moved = `${old}-moved`.slice(0, 40);
	const changer = cookies.member ?? cookies.admin;
	const change = async (from, to) => {
		const response = await teamForm(`${origin}/b/${from}`, changer, 'slug', { slug: to });
		await response.body?.cancel().catch(() => {});
		const location = response.headers.get('location') ?? '';
		return { ok: response.status === 303 && location.includes(`/b/${to}/`), said: `HTTP ${response.status}${location ? ` to ${location}` : ''}` };
	};
	const there = await change(old, moved);
	results.add('former slug', `the team page moves ${old} to ${moved}`, there.ok, there.said);
	if (!there.ok) return;
	try {
		const expected = { member: `308 to /b/${moved}/kit`, admin: `308 to /b/${moved}/kit`, stranger: '404', anonymous: 'sign-in' };
		for (const [role, want] of Object.entries(expected)) {
			if (cookies[role] === undefined) continue;
			const said = await pageOutcome(`${origin}/b/${old}/kit`, cookies[role] ?? undefined);
			results.add(`former slug /b/${old}/kit: ${role}`, role === 'member' || role === 'admin' ? 'led on' : 'as an unknown slug', said === want, `got ${said}, expected ${want}`);
		}
		const unknown = await pageOutcome(`${origin}/b/no-such-brand-${Date.now().toString(36)}/kit`, cookies.stranger ?? undefined);
		results.add('former slug', 'an unknown slug, for comparison: 404 to a stranger', unknown === '404', unknown);
		const fresh = await pageOutcome(`${origin}/b/${moved}/studio`, changer);
		results.add('former slug', `the new address /b/${moved} opens`, fresh === 'open', fresh);
	} finally {
		const back = await change(moved, old);
		results.add('former slug', `moved back to ${old}`, back.ok, back.said);
	}
}

/**
 * Someone taken out of the brand on its team page opens nothing of it afterwards (404, as any
 * stranger), and opening `/`, which catches up used invites, does not let them back in.
 * `makeMember()` gives a new member as `{ cookie, email }`.
 */
export async function removedMember({ brandUrl, cookie, makeMember }, results) {
	let member;
	try {
		member = await makeMember();
	} catch (e) {
		return results.fail('removed member', 'is made', e.message);
	}
	const before = await pageOutcome(`${brandUrl}/studio`, member.cookie);
	results.add('removed member', 'opens the studio while a member', before === 'open', before);
	const team = await get(`${brandUrl}/team`, { cookie }).then((r) => r.text());
	const at = team.indexOf(member.email);
	const account = at >= 0 ? /name="account" value="([^"]+)"/.exec(team.slice(at))?.[1] : undefined;
	if (!account) return results.fail('removed member', 'is on the team page', `${member.email} not found with an account`);
	const removed = await teamForm(brandUrl, cookie, 'remove', { account });
	const text = await removed.text();
	results.add('removed member', 'the team page removes them', removed.status === 200 && /no longer belongs/.test(text), `HTTP ${removed.status}`);
	for (const [target, path] of [['studio', '/studio'], ['guide', '/guide'], ['team', '/team'], ['kit', '/kit']]) {
		const said = await pageOutcome(`${brandUrl}${path}`, member.cookie);
		results.add('removed member', `${target}: 404`, said === '404', said);
	}
	const home = await get(`${new URL(brandUrl).origin}/`, { cookie: member.cookie });
	await home.body?.cancel().catch(() => {});
	const after = await pageOutcome(`${brandUrl}/studio`, member.cookie);
	results.add('removed member', 'after opening / (invites caught up): still 404', after === '404', after);
}

/**
 * The chosen logo by its address with a version (`/brand/export/logo.svg?v=`, as the brand cards
 * on `/` show it): for a draft brand only its people get it, and never with a public cache header
 * (a shared cache would hand a member's copy to anyone); once signed off it is public. Asked as an
 * `<img>` asks (no `text/html`, so the anonymous get 401, not the sign-in page).
 */
export async function logoByAddress({ brandUrl, cookies, published }, results) {
	const { origin, pathname } = new URL(brandUrl);
	const home = await get(`${origin}/`, { cookie: cookies.admin }).then((r) => r.text());
	const found = new RegExp(`${pathname}/brand/export/logo\\.svg\\?v=[0-9a-f]+`).exec(home.replace(/&amp;/g, '&'))?.[0];
	const label = `logo by address (${published ? 'signed off' : 'draft'})`;
	if (!found) return results.fail(label, 'on the brand card of /', 'no logo.svg?v= address on /');
	const want = published ? { member: 'open', stranger: 'open', anonymous: 'open' } : { member: 'open', stranger: '404', anonymous: '401' };
	for (const [role, expected] of Object.entries(want)) {
		if (cookies[role] === undefined) continue;
		const response = await get(`${origin}${found}`, { cookie: cookies[role] ?? undefined, headers: { accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' } });
		await response.body?.cancel().catch(() => {});
		const got = outcome(response.status, response.headers.get('location') ?? '');
		const cache = response.headers.get('cache-control') ?? '';
		const shared = /\bpublic\b/.test(cache);
		results.add(`${label}: ${role}`, published ? 'served' : 'not public', got === expected && (published || !shared), `got ${got}, expected ${expected}; cache-control: ${cache || 'none'}`);
	}
}

/**
 * Signing off is the person's decision: `publish_brand` over MCP without `confirmed` (no person
 * said yes) is refused and the brand stays a draft; the same tool clicked in the studio (the act
 * endpoint, with a session) signs it off. Returns whether the click published.
 */
export async function publishByPerson({ brandUrl, keys, clicker }, results) {
	const isPublished = async () => {
		const state = await get(`${brandUrl}/studio/api/state`, { cookie: clicker, headers: { accept: SCRIPT_ACCEPT } }).then((r) => r.json());
		return Boolean(state.draft?.published);
	};
	try {
		const session = await mcpSession(`${brandUrl}/mcp/${keys.edit}`);
		const result = await session.request('tools/call', { name: 'publish_brand', arguments: {} });
		const text = (result?.content ?? []).map((part) => part.text ?? '').join(' ');
		const still = !(await isPublished());
		results.add('publish_brand over MCP, no confirmed', 'refused, still a draft', Boolean(result?.isError) && still, `${result?.isError ? 'an error' : 'no error'}, ${still ? 'a draft' : 'published'}: ${text.slice(0, 120)}`);
	} catch (e) {
		results.fail('publish_brand over MCP, no confirmed', 'refused, still a draft', e.message);
	}
	const clicked = await act(brandUrl, clicker, 'publish_brand').catch((e) => ({ isError: true, text: e.message }));
	const done = !clicked.isError && (await isPublished());
	results.add('publish_brand clicked in the studio', 'signs off', done, (clicked.text ?? '').split('\n')[0].slice(0, 160));
	return done;
}

/**
 * Every export the brand lists, fetched by someone not signed in once it is signed off, searched
 * for the markers (the planted competitor among them: competitors are the team's, never public).
 * `files` are full addresses (`exportFiles`); pages the reply names besides the exports (the brand
 * page, the studio) are not public and are skipped; the kit pages are searched by searchPublic.
 */
export async function searchExports({ brandUrl, files, markers }, results) {
	const prefix = new URL(brandUrl).pathname;
	for (const address of files) {
		const path = new URL(address).pathname.slice(prefix.length);
		if (!/^\/brand\/export\/|^\/llms\.txt$/.test(path)) continue;
		const where = `public ${path}`;
		const response = await get(address);
		if (response.status !== 200) {
			await response.body?.cancel().catch(() => {});
			results.fail(where, 'answers', `HTTP ${response.status}`);
			continue;
		}
		const bytes = new Uint8Array(await response.arrayBuffer());
		const parts = await textsOf(address, bytes, response.headers.get('content-type') ?? '').catch(() => []);
		// Pictures give no text; their bytes are searched as they are (an SVG, a PNG's text chunks).
		const text = [...parts.map((part) => part.text), new TextDecoder().decode(bytes)].join('\n');
		const leaks = Object.entries(markers).filter(([, marker]) => text.includes(marker));
		results.add(where, 'shows no private material', leaks.length === 0, leaks.map(([place, marker]) => `the ${place} is in it (…${contextOf(text, marker)})`).join(' | '));
	}
}
