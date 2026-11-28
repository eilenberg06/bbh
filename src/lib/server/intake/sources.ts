import { randomBytes } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SOURCE_KINDS, type Extract, type Source, type SourceFile, type SourceKind } from '#lib/intake.ts';
import { perBrand } from '../brands/context.ts';
import { announceChange } from '../draft.ts';
import { dataDir, dataPath, safeName } from '../files.ts';
import { readJson, writeJson } from '../store.ts';

/**
 * The sources of the brand being worked on (the request's, `brands/context.ts`): the list in
 * `sources.json`, and a folder `sources/<id>/` per source for its uploaded file and whatever
 * reading it produces (pages as pictures, logos cut out of a PDF, a poster frame), all in that
 * brand's folder.
 */

const KEY = 'sources.json';

/** The largest upload that is accepted, in bytes (40 MB; a brand film can be heavy). */
export const MAX_UPLOAD = 40 * 1024 * 1024;

const load = async (): Promise<Source[]> => (await readJson<Source[]>(KEY)) ?? [];

/** The end of each brand's queue of changes: brands do not wait for each other. */
const queue = perBrand(() => ({ last: Promise.resolve() as Promise<unknown> }));

/** Changes the stored list, one change after the other (see `updateDraft`). */
function update<T>(change: (sources: Source[]) => T): Promise<T> {
	const mine = queue();
	const run = mine.last.then(async () => {
		const sources = await load();
		const result = change(sources);
		await writeJson(KEY, sources);
		announceChange();
		return result;
	});
	mine.last = run.catch(() => {});
	return run;
}

export const listSources = load;

export const getSource = async (id: string) => (await load()).find((source) => source.id === id);

/** The source, or an error that names what exists. */
export async function requireSource(id: string): Promise<Source> {
	const sources = await load();
	const source = sources.find((entry) => entry.id === id);
	if (!source)
		throw new Error(
			sources.length
				? `There is no source "${id}". Sources: ${sources.map((entry) => `${entry.id} (${entry.name})`).join(', ')}.`
				: `There is no source "${id}". No source has been added yet.`
		);
	return source;
}

/** The folder of a source (created if needed). */
export const sourceDir = (id: string) => dataDir('sources', id);

/** The path of a file in a source's folder. Throws on a name that would leave the folder. */
export const sourcePath = (id: string, ...file: string[]) => dataPath('sources', id, ...file);

const newId = (kind: SourceKind) => `${kind}-${randomBytes(4).toString('hex')}`;

export type NewSource =
	| { kind: 'website'; url: string; guidelineUrl?: string }
	| { kind: 'social'; url: string }
	| { kind: 'text'; text: string; name?: string }
	| { kind: 'pdf' | 'image' | 'video' | 'logo' | 'font'; file: { name: string; type: string; bytes: Uint8Array } };

function httpUrl(given: string): string {
	const text = given.trim();
	const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
	if (!/^https?:$/.test(url.protocol)) throw new Error('Only http and https addresses can be read.');
	return url.href;
}

const hostOf = (url: string) => new URL(url).host.replace(/^www\./, '');

/**
 * Adds a source to the list with status `queued`, storing its file if it has one. It is not read
 * yet: `readSource` in `extract.ts` does that.
 */
export async function addSource(input: NewSource): Promise<Source> {
	if (!(SOURCE_KINDS as readonly string[]).includes(input.kind)) throw new Error(`Unknown kind of source "${input.kind}".`);
	const id = newId(input.kind);
	const base = { id, kind: input.kind, addedAt: new Date().toISOString(), status: 'queued' as const };
	let source: Source;
	if (input.kind === 'website') {
		const url = httpUrl(input.url);
		const guidelineUrl = input.guidelineUrl?.trim() ? httpUrl(input.guidelineUrl) : undefined;
		source = { ...base, name: hostOf(url), url, guidelineUrl };
	} else if (input.kind === 'social') {
		const url = httpUrl(input.url);
		source = { ...base, name: `${hostOf(url)}${new URL(url).pathname.replace(/\/$/, '')}`, url };
	} else if (input.kind === 'text') {
		const text = input.text.trim();
		if (!text) throw new Error('The text is empty.');
		source = { ...base, name: input.name?.trim() || `${text.slice(0, 48).replace(/\s+/g, ' ')}${text.length > 48 ? '…' : ''}`, text };
	} else {
		const { name, type, bytes } = input.file;
		if (!bytes.byteLength) throw new Error(`${name} is empty.`);
		if (bytes.byteLength > MAX_UPLOAD)
			throw new Error(`${name} is ${(bytes.byteLength / 1e6).toFixed(0)} MB; the limit is ${MAX_UPLOAD / 1024 / 1024} MB.`);
		const stored = safeName(name);
		await writeFile(path.join(await sourceDir(id), stored), bytes);
		const file: SourceFile = { name, type, size: bytes.byteLength, path: stored };
		source = { ...base, name, file };
	}
	await update((sources) => void sources.push(source));
	return source;
}

/** Changes fields of a source. Returns it as stored, or `undefined` if it has been removed meanwhile. */
export const patchSource = (id: string, patch: Partial<Omit<Source, 'id' | 'kind'>>) =>
	update((sources) => {
		const source = sources.find((entry) => entry.id === id);
		if (source) Object.assign(source, patch);
		return source;
	});

/** Removes a source and its folder. */
export async function removeSource(id: string): Promise<Source> {
	const source = await requireSource(id);
	await update((sources) => void sources.splice(sources.findIndex((entry) => entry.id === id), 1));
	await rm(sourcePath(id), { recursive: true, force: true });
	return source;
}

/** Removes every source. For starting a new brand in place of the old one. */
export async function resetSources(): Promise<void> {
	await update((sources) => void sources.splice(0));
	await rm(dataPath('sources'), { recursive: true, force: true });
}

/** The bytes of a source's uploaded file. */
export async function sourceBytes(source: Source): Promise<Buffer> {
	if (!source.file) throw new Error(`${source.name} has no file.`);
	return readFile(sourcePath(source.id, source.file.path));
}

/** Every extract there is, with the source it came from, in the order the sources were added. */
export async function extracts(): Promise<{ source: Source; extract: Extract }[]> {
	return (await load()).flatMap((source) => (source.extract ? [{ source, extract: source.extract }] : []));
}
