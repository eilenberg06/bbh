import type { Reroute } from '@sveltejs/kit/hooks';
import { splitBrandPath } from '#lib/brands.ts';

/**
 * Brands live under `/b/<slug>/...`, but their routes are written once, without the prefix:
 * `/b/halde/kit/colors` is served by `routes/kit/colors`. This runs in the browser and on the
 * server, before a route is matched; `event.url` keeps the prefix, so the hook in
 * `hooks.server.ts` still knows which brand is meant. `/b/<slug>` alone is a route of its own.
 */
export const reroute: Reroute = ({ url }) => {
	const split = splitBrandPath(url.pathname);
	return split?.rest ? split.rest : undefined;
};
