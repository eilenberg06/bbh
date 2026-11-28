import { AsyncLocalStorage } from 'node:async_hooks';
import type { Access, BrandMeta } from '#lib/brands.ts';
import type { User } from '#lib/server/accounts/guard.ts';

/**
 * Which brand the code that runs now is about. `hooks.server.ts` enters it once per request
 * (`runInBrand`), and everything below reads it from here instead of being passed it: the store,
 * the files, the links, the change events. It survives awaits and timers. It does not reach
 * callbacks that run in someone else's context (an `EventEmitter` listener runs in the emitter's,
 * a Playwright route handler in the browser connection's): resolve what you need before, or wrap
 * the callback with `keepBrand`.
 */

export type BrandContext = {
	brand: BrandMeta;
	/** The brand's folder, `<DATA_DIR>/brands/<id>/`. */
	dir: string;
	/** Why this request may see the brand. */
	access: Access;
	/** Who is asking, when someone is signed in (an MCP client is nobody). */
	user: User | null;
	/** This server's address as the request saw it, for addresses in texts that leave the server. */
	origin: string;
	/** The request's own `event.fetch`: a request to this server, in-process, as the same visitor. */
	fetch: typeof fetch;
};

// On `globalThis`: in dev a module is loaded again when it is edited, and a second store would
// not see what the first one holds. SvelteKit's own request store is emptied inside `resolve`.
const shared = globalThis as { __bbhBrand?: AsyncLocalStorage<BrandContext> };
const storage = (shared.__bbhBrand ??= new AsyncLocalStorage<BrandContext>());

/** Runs `fn` for a brand: everything it calls, and everything that awaits it, is about that brand. */
export function runInBrand<T>(context: BrandContext, fn: () => T): T {
	return storage.run(context, fn);
}

/** The brand the code is about. Throws outside a brand: nothing may fall back to "some brand". */
export function currentBrand(): BrandContext {
	const context = storage.getStore();
	if (!context) throw new Error('This runs outside a brand: it is only possible for a request to a brand, under /b/<brand>/.');
	return context;
}

/** The brand the code is about, or undefined outside one. */
export const maybeBrand = (): BrandContext | undefined => storage.getStore();

/**
 * `fn`, bound to the brand of the moment it is wrapped, for a callback that will run in a context
 * of its own (a Playwright route handler, an emitter's listener). Outside a brand `fn` is returned
 * as it is.
 */
export function keepBrand<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
	const context = storage.getStore();
	if (!context) return fn;
	return (...args) => storage.run(context, () => fn(...args));
}

/**
 * Something the process keeps once per brand instead of once for all (a map of running work, a
 * "busy" flag, a cache): `const running = perBrand(() => new Map())`, then `running()` is the
 * current brand's. Throws outside a brand.
 */
export function perBrand<T>(make: (brand: BrandMeta) => T): () => T {
	const made = new Map<string, T>();
	return () => {
		const { brand } = currentBrand();
		if (!made.has(brand.id)) made.set(brand.id, make(brand));
		return made.get(brand.id)!;
	};
}

/** Whether whoever asks may change the brand and see all of it: one of its people, or our team. */
export function isMember(): boolean {
	const access = maybeBrand()?.access;
	return access === 'member' || access === 'admin';
}
