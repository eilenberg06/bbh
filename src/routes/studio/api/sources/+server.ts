import { error, json } from '@sveltejs/kit';
import { kindOfFile, type Source, type SourceKind } from '#lib/intake.ts';
import { describeError } from '#lib/server/claude.ts';
import { readSource } from '#lib/server/intake/extract.ts';
import { addSource, listSources, type NewSource } from '#lib/server/intake/sources.ts';
import { decodeText } from '#lib/server/intake/text-file.ts';
import type { RequestHandler } from './$types';

/** The most files one request may carry (as on the upload page). */
const MAX_FILES = 40;

/** The sources, as `{ sources }`. */
export const GET: RequestHandler = async () => json({ sources: await listSources() }, { headers: { 'cache-control': 'no-store' } });

/**
 * Adds sources and starts reading them. Two ways to send:
 * - JSON `{ kind: 'website', url, guidelineUrl? }`, `{ kind: 'social', url }` or `{ kind: 'text', text, name? }`
 * - `multipart/form-data` with one or more `file` parts; each becomes a source of the kind its
 *   type says (pdf, image, video, logo for an SVG, font, text). An optional `kind` part overrides
 *   that for all of them (to upload a PNG as a logo).
 * Answers `{ sources: Source[], rejected: { name, reason }[] }` with the sources just added, still unread.
 */
export const POST: RequestHandler = async ({ request, url }) => {
	const added: Source[] = [];
	const rejected: { name: string; reason: string }[] = [];
	const add = async (input: NewSource, name: string) => {
		try {
			const source = await addSource(input);
			added.push(source);
			void readSource(source.id, url.origin);
		} catch (e) {
			rejected.push({ name, reason: describeError(e) });
		}
	};
	if (request.headers.get('content-type')?.includes('multipart/form-data')) {
		const form = await request.formData();
		const forced = form.get('kind');
		// As on the upload page: more is more likely a folder dropped by mistake, and each is a reading.
		if (form.getAll('file').length > MAX_FILES) error(400, `Send at most ${MAX_FILES} files at a time.`);
		for (const part of form.getAll('file')) {
			if (!(part instanceof File)) continue;
			const kind = (typeof forced === 'string' && forced ? forced : kindOfFile(part.name, part.type)) as SourceKind | undefined;
			if (!kind || kind === 'website' || kind === 'social') {
				rejected.push({ name: part.name, reason: 'This kind of file cannot be read. Use a PDF, an image, an SVG, a video, a font file or a text file.' });
				continue;
			}
			const bytes = new Uint8Array(await part.arrayBuffer());
			if (kind === 'text') {
				try {
					await add({ kind, text: decodeText(bytes, part.name).text, name: part.name }, part.name);
				} catch (e) {
					rejected.push({ name: part.name, reason: describeError(e) });
				}
			} else await add({ kind, file: { name: part.name, type: part.type, bytes } }, part.name);
		}
	} else {
		const body = (await request.json().catch(() => null)) as Record<string, string> | null;
		if (!body || typeof body.kind !== 'string') error(400, 'Send { kind, ... } as JSON, or files as multipart/form-data.');
		if (body.kind === 'website') await add({ kind: 'website', url: body.url ?? '', guidelineUrl: body.guidelineUrl }, body.url ?? 'website');
		else if (body.kind === 'social') await add({ kind: 'social', url: body.url ?? '' }, body.url ?? 'profile');
		else if (body.kind === 'text') await add({ kind: 'text', text: body.text ?? '', name: body.name }, body.name ?? 'text');
		else error(400, `A ${body.kind} source is sent as a file.`);
	}
	return json({ sources: added, rejected });
};
