import { page } from '$app/state';

/**
 * The address of a page or endpoint of the brand that is open, for links and for requests from a
 * page: `href={at('/kit/colors')}`, `fetch(at('/studio/api/state'))`.
 *
 * Brands are going to live under `/b/<brand>/...`. Under such an address this puts the prefix in
 * front; anywhere else the address is returned as it is. Every address inside this app goes
 * through here, so that nothing has to be rewritten when the prefix arrives. Not for addresses
 * that belong to no brand (`/start`, `/health`, sign-in).
 */
export function at(path: string): string {
	const brand = page.params?.brand;
	return brand ? `/b/${brand}${path}` : path;
}
