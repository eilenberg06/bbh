import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { dev } from '$app/env';
import * as privateEnv from '$app/env/private';
import { SLUG, globalRoute, isGlobalRoute, mcpRoute, splitBrandPath, type Access, type BrandMeta } from '#lib/brands.ts';
import { catchUpInvites } from '#lib/server/accounts/brand-invite.ts';
import { hereOf, readSession, signInAddress, type User } from '#lib/server/accounts/guard.ts';
import { COOKIE } from '#lib/server/accounts/sessions.ts';
import { decideAccess, refusalFor, type Refusal } from '#lib/server/brands/access.ts';
import { maybeBrand, runInBrand } from '#lib/server/brands/context.ts';
import { verifyFileUrl } from '#lib/server/capture/files.ts';
import { checkUploadLink } from '#lib/server/intake/upload-links.ts';
import { brandBySlug, brandDir, brandOfMcpKey, isMemberOf, migrateRootBrand, openRegistry } from '#lib/server/brands/registry.ts';

/**
 * Runs before every request, in this order: who is asking (the session cookie into
 * `event.locals`), which brand the address names (`/b/<slug>/...`), whether the asker may see it
 * (`brands/access.ts`), and then the request itself inside that brand (`runInBrand`), so the
 * store, the files and the links below all work on that brand's folder and nothing else.
 *
 * Every route that `#lib/brands.ts` does not name as global belongs to a brand and answers only
 * under a brand's prefix: without one it is 404, the server's own requests included. A global
 * route under a brand's prefix is 404 as well, so each page has one address.
 *
 * SvelteKit's own origin check on form posts stays on: it is what stops a form on another site
 * from posting here with someone's cookie.
 */

/** At start: a data folder from before there were many brands is moved into one, then every brand folder is read. */
export const init: ServerInit = async () => {
	await migrateRootBrand();
	const index = await openRegistry();
	const slugs = [...index.brands.values()].map((brand) => brand.slug);
	console.log(`[brands] ${slugs.length} brand${slugs.length === 1 ? '' : 's'}: ${slugs.join(', ') || 'none yet'}.`);
};

const TEST_COOKIE = 'bbh_test';
const TEST_USER: User = { id: 'test-admin', email: 'test-admin@localhost', admin: true };

// Read through the module object: `TEST_SESSION_IN_BUILD` is declared in `src/env.ts` by the
// infrastructure, and must type-check before and after it arrives there.
const env = privateEnv as unknown as Record<string, string | undefined>;
/** A setting, or undefined when it is not declared (a test's stand-in for the module may not have it). */
function setting(name: string): string | undefined {
	try {
		return env[name];
	} catch {
		return undefined;
	}
}

/**
 * Whether the test session may count at all: under the dev server, or in a production build only
 * when `TEST_SESSION_IN_BUILD=1` says so as well (`scripts/with-server.mjs --build`). A
 * `TEST_SESSION` left on a host by mistake then opens nothing.
 */
function testSessionAllowed(): boolean {
	if (setting('TEST_SESSION_IN_BUILD') === '1') return true;
	return dev && process.env.NODE_ENV !== 'production';
}

/** The test session of `scripts/with-server.mjs`: only when TEST_SESSION is set, and only with its exact value. */
function isTestSession(event: RequestEvent): boolean {
	if (!testSessionAllowed()) return false;
	const expected = Buffer.from(setting('TEST_SESSION') ?? '');
	const given = Buffer.from(event.cookies.get(TEST_COOKIE) ?? '');
	return expected.length >= 16 && expected.length === given.length && timingSafeEqual(expected, given);
}

async function readWho(event: RequestEvent): Promise<void> {
	try {
		const { user, session } = await readSession(event.cookies, event.url);
		event.locals.user = user;
		event.locals.session = session;
	} catch (e) {
		// A broken sessions file must not take every page down with it, the voice page included.
		console.error('[accounts] could not read the session:', e);
		event.locals.user = null;
		event.locals.session = null;
	}
	if (!event.locals.user && isTestSession(event)) event.locals.user = TEST_USER;
}

function refuse(event: RequestEvent, how: Refusal): never {
	if (how === 'sign-in') redirect(303, signInAddress(hereOf(event.url)));
	if (how === 'unauthorized') error(401, 'Sign in first.');
	error(404, 'Not found');
}

async function isPublished(brand: BrandMeta): Promise<boolean> {
	try {
		const draft = JSON.parse(await readFile(path.join(brandDir(brand.id), 'draft.json'), 'utf8')) as { published?: unknown };
		return Boolean(draft.published);
	} catch {
		return false;
	}
}

/** Whether a signed address (an upload page, a capture file) carries this brand's signature; checked inside the brand, as the signature names it. */
async function linkValid(event: RequestEvent, brand: BrandMeta, routeId: string): Promise<boolean> {
	const context = { brand, dir: brandDir(brand.id), access: 'link' as const, user: null, origin: event.url.origin, fetch: event.fetch };
	return runInBrand(context, async () => {
		try {
			if (routeId.startsWith('/upload/')) return (await checkUploadLink(event.params.token ?? '')).state !== 'invalid';
			const rel = event.params.path ?? '';
			return (
				rel.startsWith('design-system/') &&
				verifyFileUrl(event.params.id ?? '', rel, event.url.searchParams.get('exp'), event.url.searchParams.get('sig'))
			);
		} catch {
			return false;
		}
	});
}

/** The brand an address names and why the asker may see it, or a refusal (thrown). */
async function enter(event: RequestEvent, slug: string, rest: string, routeId: string): Promise<{ brand: BrandMeta; access: Access }> {
	const user = event.locals.user;
	const method = event.request.method;
	const mcp = mcpRoute(routeId);
	if (mcp) {
		// The key alone names the brand, so a client keeps working after the slug changes. The
		// build key opens only the build endpoint; the edit key opens both.
		const keyed = await brandOfMcpKey(event.params.key ?? '');
		if (!keyed || (keyed.kind === 'build' && mcp === 'edit')) refuse(event, 'not-found');
		return { brand: keyed.brand, access: keyed.kind === 'edit' ? 'mcp-edit' : 'mcp-build' };
	}
	const named = await brandBySlug(slug);
	if (!named) refuse(event, refusalFor(user, method));
	const brand = named.brand;
	const outer = maybeBrand();
	const decision = await decideAccess({
		method,
		routeId,
		pathname: event.url.pathname,
		user,
		inherited: event.isSubRequest && outer?.brand.id === brand.id ? outer.access : undefined,
		isMember: async () => {
			if (!user) return false;
			if (await isMemberOf(brand.id, user.id)) return true;
			// A sign-up that stopped between using this brand's invite and joining it is completed
			// here, whichever of the brand's addresses the person opens first.
			return (await catchUpInvites(user.id)).some((joined) => joined.id === brand.id);
		},
		isPublished: () => isPublished(brand),
		linkValid: () => linkValid(event, brand, routeId)
	});
	// Refused the same way as for a slug that does not exist, a former one included.
	if ('refuse' in decision) refuse(event, decision.refuse);
	// A former slug leads on to the new address, but only for someone who may open it there: to
	// anyone else it is a brand that does not exist. A form, a script or an MCP client is served directly.
	if (!named.current && (method === 'GET' || method === 'HEAD')) redirect(308, `/b/${brand.slug}${rest}${event.url.search}`);
	return { brand, access: decision.access };
}

/** `/b/Halde/kit` is `/b/halde/kit`: slugs are lower case, and a typed or pasted address may not be. */
function lowerCased(url: URL): string | undefined {
	const match = /^\/b\/([^/]+)(.*)$/.exec(url.pathname);
	if (!match || match[1] === match[1].toLowerCase() || !SLUG.test(match[1].toLowerCase())) return undefined;
	return `/b/${match[1].toLowerCase()}${match[2]}${url.search}`;
}

/**
 * A change sent with someone's session must come from this site's own pages. SvelteKit checks the
 * origin of form posts only, and only in a build; a `fetch` with JSON, plain text or no content
 * type would otherwise rest on the cookie's SameSite alone, which does not hold against script on
 * this same site (the public kit is on it). The MCP addresses carry no cookie, and the server's own
 * requests (`event.fetch`) cannot be made from outside.
 */
function fromElsewhere(event: RequestEvent): boolean {
	const method = event.request.method;
	if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || event.isSubRequest) return false;
	if (!event.cookies.get(COOKIE)) return false;
	const origin = event.request.headers.get('origin');
	if (origin) return origin !== event.url.origin;
	return event.request.headers.get('sec-fetch-site') !== 'same-origin';
}

/** No page of this site may be shown inside another's frame (the team page renews keys; the studio signs off). */
function unframed(response: Response): Response {
	try {
		if (!response.headers.has('x-frame-options')) response.headers.set('x-frame-options', 'DENY');
		const policy = response.headers.get('content-security-policy');
		if (!policy) response.headers.set('content-security-policy', "frame-ancestors 'none'");
		else if (!/frame-ancestors/i.test(policy)) response.headers.set('content-security-policy', `${policy}; frame-ancestors 'none'`);
	} catch {
		// A response whose headers cannot change (one passed through as it came) is left as it is.
	}
	return response;
}

export const handle: Handle = async (input) => unframed(await answer(input));

const answer: Handle = async ({ event, resolve }) => {
	const method = event.request.method;
	if (fromElsewhere(event)) error(403, 'This request came from another site.');
	const lower = method === 'GET' || method === 'HEAD' ? lowerCased(event.url) : undefined;
	if (lower) redirect(308, lower);
	await readWho(event);
	const routeId = event.route.id;
	const split = splitBrandPath(event.url.pathname);

	if (!split?.rest) {
		// No route: SvelteKit answers 404 by itself.
		if (routeId === null) return resolve(event);
		const open = globalRoute(routeId);
		if (open === undefined) refuse(event, 'not-found');
		// The voice page's endpoints are called by script: 401, not the sign-in page, which a script cannot use.
		if (open === 'user' && !event.locals.user) refuse(event, routeId.startsWith('/api/') ? 'unauthorized' : refusalFor(null, event.request.method));
		return resolve(event);
	}
	if (routeId === null) return resolve(event);
	if (isGlobalRoute(routeId)) refuse(event, 'not-found');

	const { brand, access } = await enter(event, split.slug, split.rest, routeId);
	return runInBrand(
		{ brand, dir: brandDir(brand.id), access, user: event.locals.user, origin: event.url.origin, fetch: event.fetch },
		() => resolve(event)
	);
};
