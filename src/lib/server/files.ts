import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '$app/env/private';

/**
 * Folders under the data folder, for everything that is not one small text file (those go through
 * `store.ts`): uploaded sources, generated packs. `data/` unless DATA_DIR says otherwise.
 */

export const dataRoot = () => path.resolve(DATA_DIR || 'data');

/** One path segment that cannot leave its folder: letters, digits, dot, dash, underscore; no leading dot. */
export const SAFE_SEGMENT = /^[a-z0-9_][a-z0-9._-]*$/i;

/**
 * A path under the data folder. Every segment must be a plain name (`SAFE_SEGMENT`), so nothing a
 * caller passes can point outside it.
 */
export function dataPath(...segments: string[]): string {
	for (const segment of segments)
		if (!SAFE_SEGMENT.test(segment) || segment.includes('..')) throw new Error(`Bad path segment "${segment}"`);
	return path.join(dataRoot(), ...segments);
}

/** The same, and the folder exists afterwards. */
export async function dataDir(...segments: string[]): Promise<string> {
	const dir = dataPath(...segments);
	await mkdir(dir, { recursive: true });
	return dir;
}

/** A file name made safe to store: the base name, odd characters as dashes, never empty or hidden. */
export function safeName(name: string): string {
	const base = path.basename(name).replace(/[^a-z0-9._-]+/gi, '-').replace(/^[.-]+/, '');
	return base.slice(-120) || 'file';
}
