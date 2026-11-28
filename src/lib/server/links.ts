import { currentBrand } from './brands/context.ts';

/**
 * Addresses of the brand a request is about, for texts that leave the server (tool replies,
 * exports, files for agents) and for the server's own requests to itself. Brands live under
 * `/b/<slug>/...`; this is the one place on the server that adds the prefix, so every address the
 * server writes out goes through here. All of it throws outside a brand.
 */

/** The prefix of the brand the current request is about: `/b/halde`. */
export function brandPrefix(): string {
	return `/b/${currentBrand().brand.slug}`;
}

/** A path of this brand, for a link on this server: `brandPath('/kit')` is `/b/halde/kit`. */
export const brandPath = (path: string): string => `${brandPrefix()}${path}`;

/** The full address of a path of this brand: `brandUrl(origin, '/kit')` is `<origin>/b/halde/kit`. */
export function brandUrl(origin: string, path: string): string {
	return `${origin}${brandPath(path)}`;
}

/**
 * A request to a page of this brand, answered in-process by this server as the same visitor (the
 * request's own `event.fetch`): for renders the server makes of its own pages. The hook lets it in
 * because it is a sub-request of the same brand; nothing from outside can make one.
 */
export function selfFetch(path: string, init?: RequestInit): Promise<Response> {
	return currentBrand().fetch(brandPath(path), init);
}
