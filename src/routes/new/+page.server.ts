import { fail, redirect } from '@sveltejs/kit';
import { slugify } from '#lib/brands.ts';
import { requireUser } from '#lib/server/accounts/guard.ts';
import { inMode } from '#lib/server/accounts/pages.ts';
import { QUOTA } from '#lib/server/accounts/config.ts';
import { BrandLimitReached, createBrand, slugProblem } from '#lib/server/brands/registry.ts';
import { slugFormProblem, tidySlug } from '#lib/components/front/slug.ts';
import { modeOf } from '../account/forms.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * A new brand: its name, and its address (the slug), which is made from the name and may be
 * changed here. The person who makes it is its first member. Then on to the brand's own start
 * page, which offers the two ways in (the brand that exists, or the idea).
 */

export const load: PageServerLoad = (event) => {
	const user = requireUser(event);
	return { user: { email: user.email, admin: user.admin }, mode: modeOf(event.url) };
};

const text = (form: FormData, name: string, max: number) => {
	const value = form.get(name);
	return typeof value === 'string' ? value.slice(0, max) : '';
};

export const actions: Actions = {
	create: async (event) => {
		const user = requireUser(event);
		const form = await event.request.formData();
		const name = text(form, 'name', 200).trim();
		const typed = tidySlug(text(form, 'slug', 200));
		if (!name) return fail(400, { field: 'name' as const, message: 'Give the brand a name. A working name is fine.', name, slug: typed });
		if (name.length > 80) return fail(400, { field: 'name' as const, message: 'Keep the name under 80 characters.', name, slug: typed });
		// "!" or "★★★" would quietly become the address `brand`.
		if (!typed && slugify(name) === 'brand' && !/brand/i.test(name))
			return fail(400, {
				field: 'name' as const,
				message: 'The name needs a letter or digit (a to z, 0 to 9) for the address. Change it, or type an address below.',
				name,
				slug: typed
			});
		const slug = typed || slugify(name);
		const problem = slugFormProblem(slug) ?? (await slugProblem('', slug));
		if (problem) return fail(400, { field: 'slug' as const, message: problem, name, slug });
		// A checked slug comes back as it is (or with -2 if another request took it a moment ago);
		// the name is kept with the brand, so its card and its pages are called by it at once.
		let brand: Awaited<ReturnType<typeof createBrand>>;
		try {
			// The limit is checked by the registry in the same step that makes the brand. Our team has none.
			brand = await createBrand({ name, slug, createdBy: user.id, ...(user.admin ? {} : { limit: QUOTA.brandsPerAccount }) });
		} catch (e) {
			if (!(e instanceof BrandLimitReached)) throw e;
			return fail(429, {
				field: 'form' as const,
				message: `You have started ${e.limit} brands, as many as one account may. Ask our team if you need more.`,
				name,
				slug: typed
			});
		}
		console.log(`[front] ${user.email} made the brand ${brand.slug} ("${name}").`);
		redirect(303, inMode(event.url, `/b/${brand.slug}/start`));
	}
};
