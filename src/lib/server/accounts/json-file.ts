import { rename } from 'node:fs/promises';
import path from 'node:path';
import { readJson, rootDir, writeJson } from '#lib/server/root-store.ts';

/**
 * One JSON file in the data folder itself (never in a brand's folder) that this process owns: the
 * accounts, the sessions, the invites, the rate limits. It is read once and then kept in memory (nothing else writes it; there is one server),
 * and every change runs after the one before it, so two requests at the same moment cannot lose
 * each other's change the way a plain read-change-write would.
 *
 * A file that cannot be read is handled as its contents deserve. What can be lost without harm
 * (`reset`: the sessions, which only sign people out, and the rate limits) starts empty, and the
 * damaged file is kept aside as `<name>.damaged-<time>`. What must never be lost (`refuse`: the
 * accounts, the invites) is never written over: every use fails loudly until someone repairs it,
 * and a failed read is not remembered, so the repaired file is read on the next request.
 */
export type OnDamaged = 'reset' | 'refuse';

export class JsonFile<T> {
	#value: T | undefined;
	#loading: Promise<T> | undefined;
	#queue: Promise<unknown> = Promise.resolve();

	constructor(
		readonly key: string,
		private readonly empty: () => T,
		private readonly onDamaged: OnDamaged = 'refuse'
	) {}

	async #load(): Promise<T> {
		let stored: T | undefined;
		try {
			stored = await readJson<T>(this.key);
		} catch (e) {
			if (!(e instanceof SyntaxError) || this.onDamaged === 'refuse') {
				console.error(`[accounts] ${this.key} in the data folder cannot be read, and is left as it is until it is repaired:`, e);
				throw new Error(`${this.key} in the data folder cannot be read. Nothing was changed; repair or restore the file.`, { cause: e });
			}
			const aside = `${this.key}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
			await rename(path.join(rootDir(), this.key), path.join(rootDir(), aside)).catch(() => undefined);
			console.error(`[accounts] ${this.key} in the data folder was damaged; it is kept as ${aside}, and starts again empty.`, e);
		}
		this.#value ??= stored ?? this.empty();
		return this.#value;
	}

	/** The current contents. Treat it as read only; change it through `update`. */
	async read(): Promise<T> {
		if (this.#value !== undefined) return this.#value;
		this.#loading ??= this.#load().catch((e) => {
			// Not remembered: the next request reads the file again.
			this.#loading = undefined;
			throw e;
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
