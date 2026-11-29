import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { currentBrand } from './brands/context.ts';

/**
 * Folders in the brand's own folder, for everything that is not one small text file (those go
 * through `store.ts`): uploaded sources, generated packs. The folder is the one of the request
 * being answered (`brands/context.ts`); without a brand every function here throws.
 */

/** The folder of the brand being worked on, `<DATA_DIR>/brands/<id>/`. */
export const dataRoot = () => currentBrand().dir;

/** One path segment that cannot leave its folder: letters, digits, dot, dash, underscore; no leading dot. */
export const SAFE_SEGMENT = /^[a-z0-9_][a-z0-9._-]*$/i;

/**
 * A path in the brand's folder. Every segment must be a plain name (`SAFE_SEGMENT`), so nothing a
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
