import { currentBrand } from '../../brands/context.ts';
import { onAnyChange } from '../../draft.ts';

/**
 * Keeps a slow export (the printed guideline, the brand kit zip) until its brand changes, and
 * makes sure only one of each is made at a time. A request that comes while one is being made
 * waits for it and gets the same file. A change to the brand (a decision, a source, a logo) drops
 * what that brand keeps, and nothing of any other brand; the next request makes it anew, but only
 * once the one still running from before the change has finished, so two renders of the same
 * file never run side by side.
 */

type Kept = { generation: number; result: Promise<unknown> };
type BrandCache = {
	generation: number;
	kept: Map<string, Kept>;
	/** The one still being made per key, whatever generation it is for. */
	running: Map<string, Promise<unknown>>;
};

// On `globalThis`, with one listener for the life of the server, even when this module is loaded
// again in dev. The listener is registered here, outside any brand, so it hears every brand.
const shared = globalThis as { __bbhKitCache?: Map<string, BrandCache>; __bbhKitCacheWatch?: () => void };
const brands = (shared.__bbhKitCache ??= new Map());
shared.__bbhKitCacheWatch ??= onAnyChange((brand) => {
	const cache = brands.get(brand);
	if (!cache) return;
	cache.generation++;
	cache.kept.clear();
});

/** The current brand's cache. */
function here(): BrandCache {
	const id = currentBrand().brand.id;
	let cache = brands.get(id);
	if (!cache) brands.set(id, (cache = { generation: 0, kept: new Map(), running: new Map() }));
	return cache;
}

/** The kept result for `key` in this brand, or `make()`'s, made after any earlier one for the same key has finished. */
export function keep<T>(key: string, make: () => Promise<T>): Promise<T> {
	const cache = here();
	const { generation, kept, running } = cache;
	const known = kept.get(key);
	if (known && known.generation === generation) return known.result as Promise<T>;
	const before = running.get(key) ?? Promise.resolve();
	const result = before.catch(() => undefined).then(make);
	const entry: Kept = { generation, result };
	kept.set(key, entry);
	running.set(key, result);
	result.then(
		() => {
			if (running.get(key) === result) running.delete(key);
		},
		() => {
			if (running.get(key) === result) running.delete(key);
			// A failure is not kept: the next request tries again.
			if (kept.get(key) === entry) kept.delete(key);
		}
	);
	return result;
}

/** Forgets everything this brand keeps, as a change to the brand does. For tests. */
export function forget() {
	const cache = here();
	cache.generation++;
	cache.kept.clear();
}
