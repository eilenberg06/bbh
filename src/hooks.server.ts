import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { TEST_SESSION } from '$app/env/private';
import { globalRoute, isGlobalRoute, mcpRoute, splitBrandPath, type Access, type BrandMeta } from '#lib/brands.ts';
import { hereOf, readSession, signInAddress, type User } from '#lib/server/accounts/guard.ts';
import { decideAccess, refusalFor, type Refusal } from '#lib/server/brands/access.ts';
import { maybeBrand, runInBrand } from '#lib/server/brands/context.ts';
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

/** The test session of `scripts/with-server.mjs`: only when TEST_SESSION is set, and only with its exact value. */
function isTestSession(event: RequestEvent): boolean {
	const expected = Buffer.from(TEST_SESSION ?? '');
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
	// A former slug leads on to the new address; a form, a script or an MCP client is served directly.
	if (!named.current && (method === 'GET' || method === 'HEAD')) redirect(308, `/b/${named.brand.slug}${rest}${event.url.search}`);
	const brand = named.brand;
	const outer = maybeBrand();
	const decision = await decideAccess({
		method,
		routeId,
		pathname: event.url.pathname,
		user,
		inherited: event.isSubRequest && outer?.brand.id === brand.id ? outer.access : undefined,
		isMember: () => (user ? isMemberOf(brand.id, user.id) : Promise.resolve(false)),
		isPublished: () => isPublished(brand)
	});
	if ('refuse' in decision) refuse(event, decision.refuse);
	return { brand, access: decision.access };
}

export const handle: Handle = async ({ event, resolve }) => {
	await readWho(event);
	const routeId = event.route.id;
	const split = splitBrandPath(event.url.pathname);

	if (!split?.rest) {
		// No route: SvelteKit answers 404 by itself.
		if (routeId === null) return resolve(event);
		const open = globalRoute(routeId);
		if (open === undefined) refuse(event, 'not-found');
		if (open === 'user' && !event.locals.user) refuse(event, refusalFor(null, event.request.method));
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
