import type { PageServerLoad } from './$types';

/**
 * The voice logo page itself is open, but the endpoints it calls (`/api/*`) answer only someone
 * signed in; the page says so when nobody is.
 */
export const load: PageServerLoad = ({ locals }) => ({ signedIn: locals.user !== null });
