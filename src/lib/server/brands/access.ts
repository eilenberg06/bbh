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
	/** Asked only when it matters: whether the user is one of the brand's people. */
	isMember: () => Promise<boolean>;
	/** Asked only when it matters: whether the brand is signed off. */
	isPublished: () => Promise<boolean>;
};

export async function decideAccess(ask: AccessQuestion): Promise<Decision> {
	// 1. The server's own request to a page of the same brand (a render) keeps the access of the one that made it.
	if (ask.inherited) return { access: ask.inherited };
	// 2. The MCP endpoints go by key; `hooks.server.ts` has done that before asking here.
	// 3. A signed address: the route checks the signature.
	if (isLinkRoute(ask.routeId)) return { access: 'link' };
	// 4. Our team, or one of the brand's people.
	if (ask.user?.admin) return { access: 'admin' };
	if (ask.user && (await ask.isMember())) return { access: 'member' };
	// 5. A brand that is signed off shows its kit to anyone, for reading.
	if (reading(ask.method) && isPublicRoute(ask.routeId, ask.pathname) && (await ask.isPublished())) return { access: 'public' };
	// 6. Nobody else.
	return { refuse: refusalFor(ask.user, ask.method) };
}
