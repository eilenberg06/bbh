import { isLinkRoute, isPublicRoute, type Access } from '#lib/brands.ts';
import type { User } from '#lib/server/accounts/guard.ts';

/**
 * Whether a request may see a brand, and why: the order of `docs/plan-brands.md`, on its own so it
 * can be tried without a server. `hooks.server.ts` asks it for every request to a brand that is
 * not an MCP endpoint (those go by key, before this).
 */

/** How a request is turned away: sent to sign in, told to sign in (a form, a script), or told nothing. */
export type Refusal = 'sign-in' | 'unauthorized' | 'not-found';
export type Decision = { access: Access } | { refuse: Refusal };

const reading = (method: string) => method === 'GET' || method === 'HEAD';

/** Someone not signed in is asked to sign in; someone signed in learns nothing, not even that the brand exists. */
export function refusalFor(user: User | null, method: string): Refusal {
	if (user) return 'not-found';
	return reading(method) ? 'sign-in' : 'unauthorized';
}

export type AccessQuestion = {
	method: string;
	/** SvelteKit's route id, from the address without the brand's prefix. */
	routeId: string;
	pathname: string;
	user: User | null;
	/** The access of the request this one was made from, when it is the server's own request to the same brand. */
	inherited?: Access;
	/**
	 * Asked only for a signed address (`/upload/<token>`, `/capture/files/...`) from someone who is
	 * not one of the brand's people: whether its signature is this brand's. A wrong one is answered
	 * like an address of a brand that does not exist, so a made-up link tells nothing.
	 */
	linkValid?: () => Promise<boolean>;
	/** Asked only when it matters: whether the user is one of the brand's people. */
	isMember: () => Promise<boolean>;
	/** Asked only when it matters: whether the brand is signed off. */
	isPublished: () => Promise<boolean>;
};

/**
 * What a render made for the public may open besides the public routes: the pages it is made from
 * (`brand.html` from `/brand/standalone`, the PDF from `/kit/print`, the application pictures).
 */
function rendersFrom(routeId: string): boolean {
	return /^\/brand\/standalone(\/|$)/.test(routeId) || routeId === '/kit/print' || routeId === '/kit/applications';
}

export async function decideAccess(ask: AccessQuestion): Promise<Decision> {
	// 1. The server's own request to a page of the same brand (a render) keeps the access of the one
	// that made it. A render for the public reaches only what the public may read and the pages
	// renders are made from; anything else is decided as for anyone.
	if (ask.inherited && ask.inherited !== 'public') return { access: ask.inherited };
	if (ask.inherited === 'public' && reading(ask.method) && (isPublicRoute(ask.routeId, ask.pathname) || rendersFrom(ask.routeId)))
		return { access: 'public' };
	// 2. The MCP endpoints go by key; `hooks.server.ts` has done that before asking here.
	// 3. A signed address: the route checks the signature again, and the brand's own people come
	// in whatever it says. For anyone else a link that is not this brand's is like no brand at all.
	if (isLinkRoute(ask.routeId)) {
		if (!ask.linkValid || (await ask.linkValid())) return { access: 'link' };
		if (ask.user?.admin) return { access: 'admin' };
		if (ask.user && (await ask.isMember())) return { access: 'member' };
		return { refuse: refusalFor(ask.user, ask.method) };
	}
	// 4. Our team, or one of the brand's people.
	if (ask.user?.admin) return { access: 'admin' };
	if (ask.user && (await ask.isMember())) return { access: 'member' };
	// 5. A brand that is signed off shows its kit to anyone, for reading.
	if (reading(ask.method) && isPublicRoute(ask.routeId, ask.pathname) && (await ask.isPublished())) return { access: 'public' };
	// 6. Nobody else.
	return { refuse: refusalFor(ask.user, ask.method) };
}
