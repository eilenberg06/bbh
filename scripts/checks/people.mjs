// The people the access checks need, made the way a person would make them, through the server's
// own pages: an admin (the test cookie of with-server.mjs) makes an invite on /admin, a stranger
// signs up with it; a member is invited from the brand's team page and signs up with that invite
// (or joins with it, if the team page hands out a /join link). Nothing is written into the data
// folder by hand. The MCP keys are read from the brand's meta.json, which the server wrote; the
// team page shows the same two addresses once it exists.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { get } from './lib.mjs';

const form = (fields) => new URLSearchParams(fields).toString();
const FORM = 'application/x-www-form-urlencoded';

/** The `bbh_session` cookie a response sets, as "name=value". */
function sessionCookie(response) {
	for (const line of response.headers.getSetCookie?.() ?? []) {
		const [pair] = line.split(';');
		if (pair.startsWith('bbh_session=') && pair.length > 'bbh_session='.length) return pair;
	}
	return null;
}

/** An invite token in a page or an action's answer, with the page it leads to. */
function inviteIn(text) {
	const match = /\/(signup|join)\?invite=([A-Za-z0-9_\-%.~]+)/.exec(text.replace(/&amp;/g, '&'));
	return match ? { page: match[1], token: decodeURIComponent(match[2]) } : null;
}

/** POSTs a SvelteKit form action the way a browser without scripts would. */
async function postForm(url, fields, { cookie, origin }) {
	return get(url, { method: 'POST', cookie, headers: { 'content-type': FORM, origin, accept: 'text/html' }, body: form(fields) });
}

/** A new invite from /admin, by the test admin. */
export async function adminInvite({ base, cookie }) {
	const response = await postForm(`${base}/admin?/invite`, { email: '' }, { cookie, origin: base });
	const text = await response.text();
	const invite = inviteIn(text);
	if (!invite) throw new Error(`/admin gave no invite link (HTTP ${response.status}): ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
	return invite;
}

/** Signs up with an invite and returns the new session's cookie. */
export async function signUp({ base, token, email }) {
	const password = `check-brands-${randomBytes(12).toString('base64url')}`;
	const response = await postForm(`${base}/signup?invite=${encodeURIComponent(token)}&/create`, { email, password, repeat: password }, { origin: base });
	const cookie = sessionCookie(response);
	if (!cookie) {
		const text = await response.text();
		throw new Error(`Sign-up as ${email} set no session (HTTP ${response.status}): ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
	}
	return cookie;
}

/** An invite into the brand from its team page, made by `cookie` (a member or an admin). */
export async function teamInvite({ base, brandUrl, cookie }) {
	const page = await get(`${brandUrl}/team`, { cookie });
	const html = await page.text();
	if (page.status !== 200) throw new Error(`the team page ${new URL(brandUrl).pathname}/team answers ${page.status}`);
	const actions = [...html.matchAll(/<form[^>]*action="([^"]*invite[^"]*)"/gi)].map((match) => match[1].replace(/&amp;/g, '&'));
	if (!actions.length) throw new Error('the team page has no form whose action invites');
	const target = new URL(actions[0], `${brandUrl}/team`).href;
	const response = await postForm(target, { email: '' }, { cookie, origin: base });
	const invite = inviteIn(await response.text());
	if (!invite) throw new Error(`inviting from the team page gave no invite link (HTTP ${response.status})`);
	return invite;
}

const email = (who) => `${who}-${randomBytes(4).toString('hex')}@example.com`;

/**
 * Makes the stranger and the member for the brand at `brandUrl`. Each is `{ cookie }` or
 * `{ problem }` (why it could not be made: a missing page is a finding of its own).
 */
export async function makePeople({ base, brandUrl, cookie }) {
	const people = {};
	try {
		const invite = await adminInvite({ base, cookie });
		people.stranger = { cookie: await signUp({ base, token: invite.token, email: email('stranger') }) };
	} catch (e) {
		people.stranger = { problem: e.message };
	}
	try {
		people.member = await newMember({ base, brandUrl, cookie });
	} catch (e) {
		people.member = { problem: e.message };
	}
	return people;
}

/** A new member of the brand at `brandUrl`, invited from its team page by `cookie`: `{ cookie, email }`. */
export async function newMember({ base, brandUrl, cookie, who = 'member' }) {
	const invite = await teamInvite({ base, brandUrl, cookie });
	const address = email(who);
	const memberCookie = await signUp({ base, token: invite.token, email: address });
	// Someone who already had an account would use /join; a new account may need it too, once.
	if ((await get(`${brandUrl}/studio`, { cookie: memberCookie })).status !== 200 && invite.page === 'join') {
		const join = `${base}/join?invite=${encodeURIComponent(invite.token)}`;
		await postForm(join, {}, { cookie: memberCookie, origin: base });
	}
	return { cookie: memberCookie, email: address };
}

/** The two MCP keys of a brand, from the meta.json the server keeps for it. */
export async function mcpKeys(dataDir, id) {
	const meta = JSON.parse(await readFile(path.join(dataDir, 'brands', id, 'meta.json'), 'utf8'));
	return { edit: meta.mcp.edit, build: meta.mcp.build };
}
