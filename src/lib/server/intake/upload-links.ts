import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { MCP_KEY } from '$app/env/private';
import { kindOfFile, SOURCE_KINDS, type Source, type SourceKind } from '#lib/intake.ts';
import { currentBrand, perBrand } from '../brands/context.ts';
import { brandUrl } from '../links.ts';
import { readJson, writeJson } from '../store.ts';
import type { NewSource } from './sources.ts';
import { decodeText } from './text-file.ts';

/**
 * Upload links: a one-time address `/upload/<token>` where the person drops the files a model
 * cannot send itself (a 30 MB guideline PDF, a brand film, font files). The token is signed like
 * the capture's file links (`capture/files.ts`), expires after an hour, and is spent by the first
 * batch of files that is added through it, so a link that leaks from a chat is no open door. The
 * signature names the brand, so a link made for one brand is refused under another's address.
 */

/** Kinds that come as a file, and so can be dropped on the upload page. */
export const FILE_KINDS = ['pdf', 'image', 'video', 'logo', 'font', 'text'] as const satisfies readonly SourceKind[];
export type FileKind = (typeof FILE_KINDS)[number];

export const isFileKind = (kind: unknown): kind is FileKind => (FILE_KINDS as readonly unknown[]).includes(kind);

const HOUR = 60 * 60;

// With MCP_KEY the links survive a restart; without it they last as long as this server process.
// The fallback is kept on `globalThis` so a module reload in dev does not void the links handed out.
const shared = globalThis as { __bbhUploadSecret?: string };
const secret = () => MCP_KEY || (shared.__bbhUploadSecret ??= randomBytes(32).toString('hex'));

// The brand's id, not its slug: the id never changes, so a link survives a new slug (the old one leads on).
const sign = (nonce: string, exp: number, kind: string) =>
	createHmac('sha256', secret()).update(`upload\n${currentBrand().brand.id}\n${nonce}\n${exp}\n${kind}`).digest('base64url');

export type UploadLink = {
	/** Random part of the token; spent links are remembered by it. */
	nonce: string;
	/** Unix seconds. */
	exp: number;
	/** What the person was asked for: a picture dropped on this link is taken as this kind (a PNG as a logo). */
	kind?: FileKind;
};

/** A new link to the current brand. `origin` may be empty; the address is then relative (`/b/<slug>/upload/...`). */
export function newUploadLink(origin: string, kind?: FileKind): UploadLink & { url: string; token: string } {
	const nonce = randomBytes(12).toString('base64url');
	const exp = Math.floor(Date.now() / 1000) + HOUR;
	const token = `${nonce}.${exp}.${kind ?? 'any'}.${sign(nonce, exp, kind ?? 'any')}`;
	return { nonce, exp, kind, token, url: brandUrl(origin, `/upload/${token}`) };
}

/** The link a token stands for, or `undefined` if the token was not made here or was changed. */
function parse(token: string): UploadLink | undefined {
	const [nonce, expText, kindText, sig, ...rest] = token.split('.');
	if (rest.length || !nonce || !sig || !/^\d+$/.test(expText ?? '')) return undefined;
	if (kindText !== 'any' && !isFileKind(kindText)) return undefined;
	const exp = Number(expText);
	const want = Buffer.from(sign(nonce, exp, kindText));
	const got = Buffer.from(sig);
	if (want.length !== got.length || !timingSafeEqual(want, got)) return undefined;
	return { nonce, exp, kind: kindText === 'any' ? undefined : kindText };
}

/** What became of a spent link: when, and the sources its files became. */
export type SpentLink = { exp: number; usedAt: string; sources: string[] };

const KEY = 'upload-links.json';
const loadSpent = async () => (await readJson<Record<string, SpentLink>>(KEY)) ?? {};

/** The end of each brand's queue of changes to its list. */
const queue = perBrand(() => ({ last: Promise.resolve() as Promise<unknown> }));

/** Changes the list of spent links one change at a time, and forgets links that have expired anyway. */
function updateSpent<T>(change: (spent: Record<string, SpentLink>) => T): Promise<T> {
	const mine = queue();
	const run = mine.last.then(async () => {
		const spent = await loadSpent();
		const result = change(spent);
		const now = Date.now() / 1000;
		for (const [nonce, entry] of Object.entries(spent)) if (entry.exp < now) delete spent[nonce];
		await writeJson(KEY, spent);
		return result;
	});
	mine.last = run.catch(() => {});
	return run;
}

export type LinkState =
	| ({ state: 'open' } & UploadLink)
	| ({ state: 'used' } & UploadLink & { spent: SpentLink })
	| ({ state: 'expired' } & UploadLink)
	| { state: 'invalid' };

/** Whether a token can still take files. Changes nothing. */
export async function checkUploadLink(token: string): Promise<LinkState> {
	const link = parse(token);
	if (!link) return { state: 'invalid' };
	const spent = (await loadSpent())[link.nonce];
	if (spent) return { state: 'used', ...link, spent };
	if (link.exp < Date.now() / 1000) return { state: 'expired', ...link };
	return { state: 'open', ...link };
}

/**
 * Spends a token for one batch of files. Of two batches sent at the same moment only one gets it.
 * Hand the result to `settleUploadLink` once the files are added.
 */
export async function claimUploadLink(token: string): Promise<LinkState> {
	const link = parse(token);
	if (!link) return { state: 'invalid' };
	return updateSpent((spent): LinkState => {
		const before = spent[link.nonce];
		if (before) return { state: 'used', ...link, spent: before };
		if (link.exp < Date.now() / 1000) return { state: 'expired', ...link };
		spent[link.nonce] = { exp: link.exp, usedAt: new Date().toISOString(), sources: [] };
		return { state: 'open', ...link };
	});
}

/**
 * Records the sources a claimed link's files became. With none (every file was refused) the link
 * is given back, so the person can try again with other files.
 */
export const settleUploadLink = (link: UploadLink, sources: Source[]) =>
	updateSpent((spent) => {
		if (sources.length) spent[link.nonce] = { exp: link.exp, usedAt: new Date().toISOString(), sources: sources.map(({ id }) => id) };
		else delete spent[link.nonce];
	});

/**
 * A file as a new source of the kind its type says, or of `kind` where that fits: an image may
 * be taken as a logo and an SVG as an image, nothing else is reinterpreted. A text file becomes a
 * text source, so its words are kept whole. Throws with a message for the person.
 */
export function fileSource(file: { name: string; type: string; bytes: Uint8Array }, kind?: SourceKind): NewSource {
	if (kind && !(SOURCE_KINDS as readonly string[]).includes(kind)) throw new Error(`Unknown kind of source "${kind}".`);
	const detected = kindOfFile(file.name, file.type);
	const pictures: SourceKind[] = ['image', 'logo'];
	const chosen = !kind ? detected : !detected || detected === kind || (pictures.includes(kind) && pictures.includes(detected)) ? kind : undefined;
	if (kind && !chosen) throw new Error(`${file.name} looks like a ${detected} file, not a ${kind}.`);
	if (!chosen || !isFileKind(chosen))
		throw new Error(`${file.name}: this kind of file cannot be read. Use a PDF, an image, an SVG, a video, a font file or a text file.`);
	if (chosen === 'text') {
		const { text } = decodeText(file.bytes, file.name);
		return { kind: 'text', text, name: file.name };
	}
	return { kind: chosen, file };
}

const TYPES: Record<string, string> = {
	pdf: 'application/pdf',
	svg: 'image/svg+xml',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif',
	avif: 'image/avif',
	mp4: 'video/mp4',
	m4v: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm',
	woff: 'font/woff',
	woff2: 'font/woff2',
	ttf: 'font/ttf',
	otf: 'font/otf',
	txt: 'text/plain',
	md: 'text/markdown'
};

/** A media type from a file name, for a sender that gave none (a browser that does not know `.woff2`). */
export const typeOfName = (name: string) => TYPES[name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''] ?? 'application/octet-stream';

/**
 * The most one request may carry, as the Node server is told it (`BODY_SIZE_LIMIT`, read by
 * `@sveltejs/adapter-node` itself, so it is read here the same way rather than declared in
 * `env.ts`). `null` where there is none (the dev server, `Infinity`). A built server without the
 * variable takes the adapter's default of 512 KB. Leaves room for the form's own bytes.
 */
export function batchLimit(value = process.env.BODY_SIZE_LIMIT, built = !import.meta.env.DEV): number | null {
	if (!value?.trim() && built) value = '512K';
	const match = value?.trim().match(/^(\d+(?:\.\d+)?)\s*([kmg]?)b?$/i);
	if (!match) return null;
	const scale = { '': 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[match[2].toLowerCase() as '' | 'k' | 'm' | 'g'];
	return Math.floor(Number(match[1]) * scale * 0.98);
}
