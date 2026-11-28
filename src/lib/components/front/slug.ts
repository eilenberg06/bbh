import { SLUG, slugify } from '#lib/brands.ts';

/**
 * What a person types as a brand's address (the slug), read before the registry is asked whether
 * it is free: trimmed and lower-cased, and refused in plain words when it could never be one. The
 * registry's `slugProblem` then says whether another brand has or had it.
 */

/** The slug as typed, tidied: spaces around it dropped, capitals made small. */
export const tidySlug = (typed: string) => typed.trim().toLowerCase();

/** Why a typed slug cannot be one, or undefined when its form is right. */
export function slugFormProblem(slug: string): string | undefined {
	if (!slug) return 'Give the brand an address.';
	if (slug.length < 2) return 'An address is at least 2 characters.';
	if (slug.length > 40) return 'An address is at most 40 characters.';
	if (/[^a-z0-9-]/.test(slug)) return `Use only letters a to z, digits and dashes, for example “${slugify(slug)}”.`;
	if (!SLUG.test(slug)) return 'Start and end the address with a letter or digit.';
	if (slug.includes('--')) return 'Use one dash between words.';
	return undefined;
}
