import { page } from '$app/state';
import { splitBrandPath } from '#lib/brands.ts';

/**
 * The address of a page or endpoint of the brand that is open, for links and for requests from a
 * page: `href={at('/kit/colors')}`, `fetch(at('/studio/api/state'))`.
 *
 * Brands live under `/b/<slug>/...`; this puts the open brand's prefix in front. It reads the
 * address itself, not a route parameter: the brand routes are written without the prefix and
 * reached through `reroute` (`src/hooks.ts`), so there is no `brand` parameter. Outside a brand the
 * address is returned as it is. Not for addresses that belong to no brand (`/`, `/signin`).
 */
export function at(path: string): string {
	const slug = brandSlug();
	return slug ? `/b/${slug}${path}` : path;
}

/** The slug of the brand that is open, or undefined outside a brand. */
export function brandSlug(): string | undefined {
	return splitBrandPath(page.url.pathname)?.slug;
}

/** The address of this page without the brand's prefix (`/kit/colors`), for comparing with plain paths. */
export function here(): string {
	const split = splitBrandPath(page.url.pathname);
	if (!split) return page.url.pathname;
	return split.rest || '/';
}
