import { randomBytes } from 'node:crypto';
import { readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SOURCE_KINDS, type Extract, type Source, type SourceFile, type SourceKind } from '#lib/intake.ts';
import { perBrand } from '../brands/context.ts';
import { announceChange } from '../draft.ts';
import { dataDir, dataPath, safeName, SAFE_SEGMENT } from '../files.ts';
import { DamagedFile, readJson, writeJson } from '../store.ts';
import { typeOfName } from './upload-links.ts';

/**
 * The sources of the brand being worked on (the request's, `brands/context.ts`): the list in
 * `sources.json`, and a folder `sources/<id>/` per source for its uploaded file and whatever
 * reading it produces (pages as pictures, logos cut out of a PDF, a poster frame), all in that
 * brand's folder.
 */

const KEY = 'sources.json';

/** The largest upload that is accepted, in bytes (40 MB; a brand film can be heavy). */
export const MAX_UPLOAD = 40 * 1024 * 1024;

/**
 * Set by `extract.ts`: whether a reading of the source is going on in this process. Until it is set
 * nothing reads (only `extract.ts` starts readings), so a source left "reading" by a restart shows as
 * stopped even on a page that never loads that module.
 */
let readingNow: (id: string) => boolean = () => false;
export const setReadingCheck = (check: (id: string) => boolean) => void (readingNow = check);

/** Sources added since this process started; one may wait a moment between being added and being read. */
const shared = globalThis as { __bbhAddedHere?: () => Set<string> };
const addedHere = (shared.__bbhAddedHere ??= perBrand(() => new Set<string>()));

/** What a source is when its reading was cut off by a restart: nothing is reading it any more. */
const INTERRUPTED = 'Reading stopped before it was done, because the server was restarted. Read it again.';

// A reading lives in the process; one that was going on when the server stopped would otherwise
// show as "being read" for ever.
const load = async (): Promise<Source[]> =>
	(await stored()).map((source) =>
		(source.status === 'queued' || source.status === 'reading') && !readingNow(source.id) && !addedHere().has(source.id)
			? { ...source, status: 'failed', error: INTERRUPTED }
			: source
	);

/** What a source rebuilt from its folder says, after the list was found damaged. */
const REBUILT = 'The list of sources was damaged, so this one was rebuilt from its file. Read it again to see what it holds.';

/** One repair at a time per brand: every request that meets the damaged file waits for the same one. */
const repairing = perBrand(() => ({ running: undefined as Promise<Source[]> | undefined }));

/** The stored list; a damaged one is set aside and rebuilt, so the brand keeps answering. */
async function stored(): Promise<Source[]> {
	// While the list is being rebuilt, the file is not there for a moment: wait for the repair.
	const running = repairing().running;
	if (running) return running;
	let list: unknown;
	try {
		list = await readJson<unknown>(KEY);
	} catch (e) {
		if (!(e instanceof DamagedFile)) throw e;
		list = e;
	}
	if (list === undefined) return [];
	if (Array.isArray(list)) return (list as Source[]).filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string');
	const state = repairing();
	state.running ??= repair(list).finally(() => (state.running = undefined));
	return state.running;
}

/**
 * Moves a damaged `sources.json` aside (`sources.json.damaged-<time>`, kept for whoever wants to
 * look) and rebuilds the list from the source folders: each holds its upload, so a file source
 * comes back as itself, to be read again. Websites, profiles and texts lived only in the list;
 * they cannot come back, and the log says how many were lost.
 */
async function repair(found: unknown): Promise<Source[]> {
	const file = dataPath(KEY);
	const aside = `${file}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
	console.error(`[sources] ${file} is damaged (${found instanceof Error ? found.message : 'not a list'}); moved to ${aside} and rebuilt from the source folders.`);
	await rename(file, aside).catch(() => {});
	const sources: Source[] = [];
	let folders: string[] = [];
	try {
		folders = await readdir(dataPath('sources'));
	} catch {
		// No folders: nothing to rebuild from.
	}
	let lost = 0;
	for (const id of folders.sort()) {
		const kind = id.match(/^([a-z]+)-[0-9a-f]{8}$/)?.[1] as SourceKind | undefined;
		if (!kind || !(SOURCE_KINDS as readonly string[]).includes(kind)) continue;
		const dir = dataPath('sources', id);
		const names = await readdir(dir, { withFileTypes: true }).catch(() => []);
		const upload = names.find((entry) => entry.isFile() && SAFE_SEGMENT.test(entry.name) && !READER_NAMES.test(entry.name));
		if (!upload || kind === 'website' || kind === 'social' || kind === 'text') {
			lost++;
			continue;
		}
		const info = await stat(path.join(dir, upload.name));
		const name = upload.name.replace(/^upload-/, '');
		sources.push({
			id,
			kind,
			name,
			addedAt: info.mtime.toISOString(),
			status: 'failed',
			error: REBUILT,
			file: { name, type: typeOfName(name), size: info.size, path: upload.name }
		});
	}
	if (lost) console.error(`[sources] ${lost} source folder${lost === 1 ? '' : 's'} could not be rebuilt (websites, profiles and texts live only in the list).`);
	await writeJson(KEY, sources);
	return sources;
}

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

/**
 * Names the readers write into a source's folder (a preview, a poster frame, the cleaned logo,
 * the pictures of a profile, the folders of a PDF or a website reading). An upload stored under
 * one of them would be overwritten by its own reading, or deleted by the next.
 */
const READER_NAMES = /^(preview\.webp|poster\.jpg|logo\.svg|read|read-pdf|posts|logos|fonts|images|pages|(avatar|banner|share)\.[a-z0-9]+)$/i;

/** The name an upload is stored under: safe, and never one a reader writes. */
export function storedName(name: string): string {
	// Two dots in a row ("guide v2..final.pdf") would make `sourcePath` refuse the name, and the file could not be served.
	const safe = safeName(name).replace(/\.{2,}/g, '.');
	return READER_NAMES.test(safe) ? `upload-${safe}` : safe;
}

const hostOf = (url: string) => new URL(url).host.replace(/^www\./, '');

/** The host and the first segment of the path ("example.com/de"), or the host alone. */
const hostAndFirst = (url: string) => {
	const first = new URL(url).pathname.split('/').find(Boolean);
	return first ? `${hostOf(url)}/${decodeURIComponent(first).slice(0, 40)}` : hostOf(url);
};

/**
 * What a website source is called in lists: its host; with the first part of its path where
 * another source already has that host (two parts of one site, or two sites on one server); and
 * with its guideline address, so the person sees which source carries the guidelines.
 */
export function websiteName(url: string, guidelineUrl: string | undefined, others: Pick<Source, 'url'>[]): string {
	const host = hostOf(url);
	const shared = others.some((other) => other.url && hostOf(other.url) === host);
	const name = shared ? hostAndFirst(url) : host;
	return guidelineUrl ? `${name}, with guidelines at ${hostAndFirst(guidelineUrl)}` : name;
}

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
		source = { ...base, name: websiteName(url, guidelineUrl, await load()), url, guidelineUrl };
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
		const stored = storedName(name);
		await writeFile(path.join(await sourceDir(id), stored), bytes);
		const file: SourceFile = { name, type, size: bytes.byteLength, path: stored };
		source = { ...base, name, file };
	}
	addedHere().add(id);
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
