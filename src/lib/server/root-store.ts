import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '$app/env/private';

/**
 * The data folder itself, for what belongs to no brand: the accounts, the sessions, the invites,
 * the rate limits. `data/` unless DATA_DIR says otherwise; on a host, a disk that survives
 * deployments. Each brand has a folder of its own under `brands/`, reached through `store.ts`;
 * nothing of a brand is ever written here.
 */

export const rootDir = () => path.resolve(DATA_DIR || 'data');

/** What Windows answers while a virus scanner, an indexer or another reader holds the target open. */
const HELD = new Set(['EPERM', 'EACCES', 'EBUSY']);

/**
 * Renames, and tries again for a moment when the target is held: on Windows a file that is open
 * elsewhere cannot be replaced, and the hold usually ends within milliseconds.
 */
async function swapIn(partial: string, target: string): Promise<void> {
	const TRIES = 8;
	for (let attempt = 1, wait = 20; ; attempt++, wait = Math.min(wait * 2, 500)) {
		try {
			await rename(partial, target);
			return;
		} catch (e) {
			if (attempt >= TRIES || !HELD.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
			await new Promise((resolve) => setTimeout(resolve, wait));
		}
	}
}

/** Small text files in one folder, by key. `store.ts` uses the same on the brand's folder. */
export type Store = ReturnType<typeof storeIn>;

/** The store functions on a folder, which is asked for again on every call. */
export function storeIn(folder: () => string) {
	function file(key: string): string {
		if (!/^[a-z0-9][a-z0-9._-]*$/i.test(key)) throw new Error(`Bad store key "${key}"`);
		return path.join(folder(), key);
	}

	async function read(key: string): Promise<string | undefined> {
		try {
			return await readFile(file(key), 'utf8');
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
			throw e;
		}
	}

	/** Writes the whole file, then swaps it in, so a reader never sees half of it. */
	async function write(key: string, text: string): Promise<void> {
		const target = file(key);
		await mkdir(path.dirname(target), { recursive: true });
		const partial = `${target}.${randomUUID()}.tmp`;
		await writeFile(partial, text);
		try {
			await swapIn(partial, target);
		} catch (e) {
			await rm(partial, { force: true }).catch(() => {});
			throw e;
		}
	}

	async function remove(key: string): Promise<void> {
		await rm(file(key), { force: true });
	}

	async function readJson<T>(key: string): Promise<T | undefined> {
		const text = await read(key);
		return text === undefined ? undefined : (JSON.parse(text) as T);
	}

	const writeJson = (key: string, value: unknown) => write(key, JSON.stringify(value, null, 2));

	return { read, write, remove, readJson, writeJson };
}

export const { read, write, remove, readJson, writeJson } = storeIn(rootDir);
