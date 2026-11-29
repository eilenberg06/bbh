// The app's own types for SvelteKit: what every request knows about who is asking (filled in
// `hooks.server.ts`). See https://svelte.dev/docs/kit/types#app.d.ts
import type { User } from '#lib/server/accounts/guard.ts';
import type { Session } from '#lib/server/accounts/sessions.ts';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** The signed-in person, past the password and, for our team, the code. Null otherwise. */
			user: User | null;
			/** The session of the cookie, also one that still waits for its code (then `user` is null). */
			session: Session | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
