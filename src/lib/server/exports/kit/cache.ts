import { onDraftChange } from '../../draft.ts';

/**
 * Keeps a slow export (the printed guideline, the brand kit zip) until the brand changes, and
 * makes sure only one of each is made at a time. A request that comes while one is being made
 * waits for it and gets the same file. A change to the brand (`onDraftChange`: a decision, a
 * source, a logo) drops what is kept; the next request makes it anew, but only once the one still
 * running from before the change has finished, so two renders never run side by side.
 */

type Kept = { generation: number; result: Promise<unknown> };

let generation = 0;
const kept = new Map<string, Kept>();
/** The one still being made per key, whatever generation it is for. */
const running = new Map<string, Promise<unknown>>();
let listening = false;

function listen() {
	if (listening) return;
	listening = true;
	onDraftChange(() => {
		generation++;
		kept.clear();
	});
}

/** The kept result for `key`, or `make()`'s, made after any earlier one for the same key has finished. */
export function keep<T>(key: string, make: () => Promise<T>): Promise<T> {
	listen();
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

/** Forgets everything kept, as a change to the brand does. For tests. */
export function forget() {
	generation++;
	kept.clear();
}
