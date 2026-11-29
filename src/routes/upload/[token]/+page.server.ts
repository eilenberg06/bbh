import { error, fail, redirect } from '@sveltejs/kit';
import type { Mode } from '#lib/components/brand/kit.ts';
import { lookOf } from '#lib/theme.ts';
import { hereOf, signInAddress } from '#lib/server/accounts/guard.ts';
import { refusalFor } from '#lib/server/brands/access.ts';
import { kindOfFile, type SourceKind, type SourceStatus } from '#lib/intake.ts';
import { describeError } from '#lib/server/claude.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { readSource, waitForRead } from '#lib/server/intake/extract.ts';
import { addSource, listSources, MAX_UPLOAD, type NewSource } from '#lib/server/intake/sources.ts';
import {
	checkUploadLink,
	claimUploadLink,
	fileSource,
	isFileKind,
	batchLimit,
	settleUploadLink,
	typeOfName,
	type FileKind
} from '#lib/server/intake/upload-links.ts';
import type { Source } from '#lib/intake.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * The page behind an upload link (`get_upload_link`): the person drops files a model cannot send,
 * each becomes a source and is read at once. The token in the address is the only key, and it
 * takes one batch of files.
 */

/** More than this in one batch is more likely a folder dropped by mistake than brand material. */
const MAX_FILES = 40;

/** How long a send waits for quick readings (a text, a font), so the page can say what was found. */
const WAIT_SECONDS = 4;

export type Added = { id: string; name: string; kind: SourceKind; status: SourceStatus; summary?: string; error?: string };

const added = (source: Source): Added => ({
	id: source.id,
	name: source.name,
	kind: source.kind,
	status: source.status,
	summary: source.extract?.summary,
	error: source.error
});

/**
 * A token not made here for this brand (another brand's, changed, made up) opens nothing, and is
 * answered exactly as an address of a brand that does not exist (`hooks.server.ts`): so a guessed
 * token tells nobody whether the brand is there.
 */
function asUnknownBrand(user: App.Locals['user'], method: string, url: URL): never {
	const how = refusalFor(user, method);
	if (how === 'sign-in') redirect(303, signInAddress(hereOf(url)));
	if (how === 'unauthorized') error(401, 'Sign in first.');
	error(404, 'Not found');
}

export const load: PageServerLoad = async ({ params, url, locals, request }) => {
	const mode: Mode = url.searchParams.get('mode') === 'dark' ? 'dark' : 'light';
	const link = await checkUploadLink(params.token);
	if (link.state === 'invalid') asUnknownBrand(locals.user, request.method, url);
	// Whoever holds the link sees the brand's name and look, nothing of its work (strategy, material, options).
	const draft = link.state === 'expired' ? undefined : await loadDraft();
	let earlier: Added[] = [];
	if (link.state === 'used') {
		const sources = await listSources();
		earlier = link.spent.sources.flatMap((id) => {
			const source = sources.find((entry) => entry.id === id);
			return source ? [added(source)] : [];
		});
	}
	return {
		name: draft?.name ?? null,
		look: draft ? lookOf(draft) : null,
		mode,
		state: link.state,
		kind: link.kind ?? null,
		/** Unix milliseconds, for the person's own clock. */
		expiresAt: link.exp * 1000,
		usedAt: link.state === 'used' ? link.spent.usedAt : null,
		earlier,
		maxUpload: Math.min(MAX_UPLOAD, batchLimit() ?? MAX_UPLOAD),
		maxBatch: batchLimit(),
		maxFiles: MAX_FILES
	};
};

/** The kind a dropped file is taken as: what the person picked, else what the link asked for where it fits, else its own. */
function kindFor(file: File, picked: unknown, asked: FileKind | undefined): SourceKind | undefined {
	if (isFileKind(picked)) return picked;
	const own = kindOfFile(file.name, file.type);
	const pictures: (SourceKind | undefined)[] = ['image', 'logo'];
	return asked && pictures.includes(asked) && pictures.includes(own) ? asked : own;
}

export const actions: Actions = {
	default: async ({ request, params, url, locals }) => {
		// Checked before the body is read: a token that is not this brand's takes nothing in.
		if ((await checkUploadLink(params.token)).state === 'invalid') asUnknownBrand(locals.user, request.method, url);
		let form: FormData;
		try {
			form = await request.formData();
		} catch {
			return fail(400, { message: 'The files did not arrive. If they are very large, try fewer at a time.', added: [], rejected: [] });
		}
		const files = form.getAll('file').filter((part): part is File => part instanceof File && Boolean(part.name));
		const kinds = form.getAll('kind');
		if (!files.length) return fail(400, { message: 'Choose at least one file.', added: [], rejected: [] });
		if (files.length > MAX_FILES)
			return fail(400, { message: `That is ${files.length} files; send at most ${MAX_FILES} at a time.`, added: [], rejected: [] });

		const link = await claimUploadLink(params.token);
		if (link.state === 'invalid') asUnknownBrand(locals.user, request.method, url);
		if (link.state !== 'open') {
			const message =
				link.state === 'used' ? 'This link has already been used. Ask for a new one to send more.' : 'This link has expired. Ask for a new one.';
			return fail(410, { message, added: [], rejected: [] });
		}

		const sources: Source[] = [];
		const rejected: { name: string; reason: string }[] = [];
		for (const [index, file] of files.entries()) {
			try {
				if (file.size > MAX_UPLOAD) throw new Error(`${file.name} is ${(file.size / 1e6).toFixed(0)} MB; the limit is ${MAX_UPLOAD / 1024 / 1024} MB.`);
				const input: NewSource = fileSource(
					{ name: file.name, type: file.type || typeOfName(file.name), bytes: new Uint8Array(await file.arrayBuffer()) },
					kindFor(file, kinds[index], link.kind)
				);
				sources.push(await addSource(input));
			} catch (e) {
				rejected.push({ name: file.name, reason: describeError(e) });
			}
		}
		await settleUploadLink(link, sources);
		if (!sources.length) return fail(400, { message: 'None of the files could be added. The link still works.', added: [], rejected });

		for (const source of sources) void readSource(source.id, url.origin);
		await Promise.all(sources.map((source) => waitForRead(source.id, WAIT_SECONDS)));
		const now = await listSources();
		return {
			message: '',
			added: sources.map((source) => added(now.find((entry) => entry.id === source.id) ?? source)),
			rejected
		};
	}
};
