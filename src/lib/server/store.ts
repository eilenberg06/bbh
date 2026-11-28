import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '$app/env/private';

/**
 * Where the brand and its logos are kept: plain files in one folder, `data/` unless DATA_DIR says
 * otherwise. On a host, point DATA_DIR at a disk that survives deployments.
 */

const folder = () => path.resolve(DATA_DIR || 'data');

function file(key: string): string {
	if (!/^[a-z0-9][a-z0-9._-]*$/i.test(key)) throw new Error(`Bad store key "${key}"`);
	return path.join(folder(), key);
}

export async function read(key: string): Promise<string | undefined> {
	try {
		return await readFile(file(key), 'utf8');
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
		throw e;
	}
}

/** Writes the whole file, then swaps it in, so a reader never sees half of it. */
export async function write(key: string, text: string): Promise<void> {
	await mkdir(folder(), { recursive: true });
	const target = file(key);
	const partial = `${target}.${randomUUID()}.tmp`;
	await writeFile(partial, text);
	await rename(partial, target);
}

export async function remove(key: string): Promise<void> {
	await rm(file(key), { force: true });
}

export async function readJson<T>(key: string): Promise<T | undefined> {
	const text = await read(key);
	return text === undefined ? undefined : (JSON.parse(text) as T);
}

export const writeJson = (key: string, value: unknown) => write(key, JSON.stringify(value, null, 2));
