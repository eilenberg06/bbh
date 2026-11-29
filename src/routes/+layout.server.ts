import type { LayoutServerLoad } from './$types';

/**
 * For every page: whether the visitor is let in by the dev server's sign-in bypass
 * (`accounts/dev-bypass.ts`), so the account pages can mark it and nobody takes it for a real
 * session. Null everywhere else, and always in a build.
 */
export const load: LayoutServerLoad = ({ locals }) => ({
	devBypass: locals.user?.bypass ? locals.user.email : null
});
