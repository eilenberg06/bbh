import type { LayoutServerLoad } from './$types';
import { modeOf } from '../account/forms.ts';

/** Who is signed in (for the header) and light or dark, for every page of this folder. */
export const load: LayoutServerLoad = ({ locals, url }) => ({
	user: locals.user ? { email: locals.user.email, admin: locals.user.admin } : null,
	mode: modeOf(url)
});
