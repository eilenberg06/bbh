import { readJson, writeJson } from '#lib/server/root-store.ts';

/**
 * One JSON file in the data folder itself (never in a brand's folder) that this process owns: the
 * accounts, the sessions, the invites, the rate limits. It is read once and then kept in memory (nothing else writes it; there is one server),
 * and every change runs after the one before it, so two requests at the same moment cannot lose
 * each other's change the way a plain read-change-write would.
 */
export class JsonFile<T> {
	#value: T | undefined;
	#loading: Promise<T> | undefined;
	#queue: Promise<unknown> = Promise.resolve();

	constructor(
		readonly key: string,
		private readonly empty: () => T
	) {}

	/** The current contents. Treat it as read only; change it through `update`. */
	async read(): Promise<T> {
		if (this.#value !== undefined) return this.#value;
		this.#loading ??= readJson<T>(this.key).then((stored) => {
			this.#value ??= stored ?? this.empty();
			return this.#value;
		});
		return this.#loading;
	}

	/** Changes the contents in place and writes the file; the result of `change` is passed back. */
	update<R>(change: (value: T) => R | Promise<R>): Promise<R> {
		const run = this.#queue.then(async () => {
			const value = await this.read();
			const result = await change(value);
			await writeJson(this.key, value);
			return result;
		});
		// A failed change must not stop the ones queued after it.
		this.#queue = run.catch(() => undefined);
		return run;
	}

	/** Forgets the copy in memory, so the next read goes to the file (tests). */
	forget(): void {
		this.#value = undefined;
		this.#loading = undefined;
	}
}
