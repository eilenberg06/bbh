import path from 'node:path';
import { currentBrand } from './brands/context.ts';
import { storeIn } from './root-store.ts';

/**
 * Where a brand and its logos are kept: plain files in the brand's own folder,
 * `<DATA_DIR>/brands/<id>/`. The folder is the one of the request being answered
 * (`brands/context.ts`); without a brand this throws, and it never falls back to the data folder
 * itself, so nothing of one brand can land beside the accounts or in another brand. What belongs
 * to no brand goes through `root-store.ts`.
 */

const store = storeIn(() => currentBrand().dir);

export const { read, write, remove, writeJson } = store;

/** A file that is there but is not JSON: a write cut short (a full disk, a copy in progress) or a hand edit. */
export class DamagedFile extends Error {
	constructor(
		readonly file: string,
		cause: unknown
	) {
		super(`${file} is damaged and cannot be read (${cause instanceof Error ? cause.message : String(cause)}). Restore it from a backup of the data folder, or move it aside to start that part again.`, { cause });
		this.name = 'DamagedFile';
	}
}

/**
 * A JSON file of the brand, or undefined when there is none. A file that does not parse throws
 * `DamagedFile`, which names the file on disk: the server log then says which of a hundred brands
 * and which file to restore, where a bare `SyntaxError` said nothing. Nothing is overwritten.
 */
export async function readJson<T>(key: string): Promise<T | undefined> {
	const text = await read(key);
	if (text === undefined) return undefined;
	try {
		return JSON.parse(text) as T;
	} catch (e) {
		throw new DamagedFile(path.join(currentBrand().dir, key), e);
	}
}
