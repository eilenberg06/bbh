import { AREAS, type DecisionArea, type Draft } from '#lib/brand.ts';
import { SOURCE_KINDS, SOURCE_NAMES, sourceFileUrl, type Extract, type Source, type SourceKind } from '#lib/intake.ts';
import { loadDraft } from '../draft.ts';
import { brandUrl } from '../links.ts';
import { object, type Tool } from '../tool.ts';
import { isReading, readSource, waitForRead } from './extract.ts';
import { addSource, listSources, removeSource, requireSource, sourceBytes, type NewSource } from './sources.ts';
import { FILE_KINDS, fileSource, isFileKind, newUploadLink, typeOfName } from './upload-links.ts';

/**
 * The tools for bringing a brand's own material in: add_source, list_sources, get_source,
 * remove_source, read_source_again and get_upload_link. Reading happens in the background
 * (`extract.ts`); these tools add, wait a little, and say how far it is. They name their own next
 * step (`standalone`), because the brand builder's "Next:" line knows nothing of sources, and
 * before adoption there is often no brand for it to talk about.
 */

/** The largest file a model may send inline. Anything bigger goes through get_upload_link. */
export const MAX_INLINE = 2 * 1024 * 1024;

/** Longest wait inside one call, under the two minutes after which MCP clients tend to give up. */
const MAX_WAIT = 110;
const DEFAULT_WAIT = 10;

const PARTS = ['summary', 'text', 'facts', 'colors', 'fonts', 'logos', 'images', 'videos', 'copy', 'radii', 'shadows', 'motion', 'notes'] as const;
type Part = (typeof PARTS)[number];

const WAIT = {
	type: 'integer',
	minimum: 0,
	maximum: MAX_WAIT,
	description: `How many seconds to wait for the reading before answering (default ${DEFAULT_WAIT}, at most ${MAX_WAIT}). A text is read at once, a file in seconds, a website takes one to three minutes: for a website wait 0 and look again with list_sources.`
};

const ID = { type: 'string', description: 'The id of the source, as add_source or list_sources gave it (for example "pdf-1a2b3c4d").' };

const seconds = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_WAIT, Math.max(0, Math.round(value))) : DEFAULT_WAIT;

const size = (bytes: number) =>
	bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : bytes >= 1e3 ? `${Math.round(bytes / 1e3)} KB` : `${bytes} byte${bytes === 1 ? '' : 's'}`;

/** The areas of the brand decided from this source. */
const usedIn = (draft: Draft | undefined, id: string): DecisionArea[] =>
	AREAS.filter((area) => draft?.origins?.[area]?.sources.includes(id));

/** A source in a few lines: what it is, how far reading is, what came of it. */
function describeSource(source: Source, origin: string, draft: Draft | undefined): string {
	const head = `- ${source.id} (${SOURCE_NAMES[source.kind]}, "${source.name}"): ${isReading(source.id) && source.status !== 'queued' ? 'reading' : source.status === 'queued' ? 'queued (waiting to be read)' : source.status}`;
	const lines = [head];
	if (source.status === 'read' && source.extract) lines.push(`  ${source.extract.summary}`);
	if (source.status === 'failed') lines.push(`  Failed: ${source.error ?? 'no reason was given.'}`);
	if (source.url) lines.push(`  Address: ${source.url}${source.guidelineUrl ? `, guidelines: ${source.guidelineUrl}` : ''}`);
	if (source.file) lines.push(`  File: ${source.file.type || 'unknown type'}, ${size(source.file.size)}, ${brandUrl(origin, sourceFileUrl(source.id, source.file.path))}`);
	if (source.captureId) lines.push(`  Capture: ${brandUrl(origin, `/capture/${source.captureId}`)}`);
	const notes = source.extract?.notes ?? [];
	if (source.status === 'read' && notes.length) lines.push(`  Notes: ${notes.join(' ')}`);
	const used = usedIn(draft, source.id);
	if (used.length) lines.push(`  Decided from it: ${used.join(', ')}`);
	return lines.join('\n');
}

/** What to do now that these sources are where they are. */
function nextLine(sources: Source[], draft: Draft | undefined): string {
	const waiting = sources.filter((source) => source.status === 'queued' || source.status === 'reading' || isReading(source.id));
	const failed = sources.filter((source) => source.status === 'failed');
	const unused = sources.filter((source) => source.status === 'read' && !usedIn(draft, source.id).length);
	const parts: string[] = [];
	if (waiting.length)
		parts.push(`${waiting.length === 1 ? 'One source is' : `${waiting.length} sources are`} still being read: call list_sources again in a little while.`);
	if (failed.length)
		parts.push(`For a failed source, tell the person why; read_source_again tries once more, remove_source takes it off the list.`);
	if (unused.length && !waiting.length)
		parts.push(
			draft
				? `Read, and no decision taken from ${unused.length === 1 ? 'it' : 'them'} yet: ${unused.map((source) => source.id).join(', ')}. Look at what was read (get_source), tell the person briefly what you found and ask whether anything is missing or wrong; once they agree, call adopt_brand. Decisions that already exist stay unless their area is named in redo, which needs the person's say-so.`
				: 'When the person has brought everything, look at what was read (get_source), tell them briefly what you found (name, colours, typefaces, logo, what the texts say) and ask whether anything is missing or wrong; once they agree, call adopt_brand, which starts the brand from it.'
		);
	if (!parts.length)
		parts.push(sources.length ? 'Everything is read and adopted. review_brand says what is still missing, unclear or wrong.' : 'Ask the person what the brand already has and add it with add_source.');
	return `Next: ${parts.join(' ')}`;
}

/** A source the same as the one being added, so adding it twice is not two readings. */
async function sameAs(input: NewSource, sources: Source[]): Promise<Source | undefined> {
	const plain = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
	for (const source of sources) {
		if (source.kind !== input.kind) continue;
		if ((input.kind === 'website' || input.kind === 'social') && source.url && plain(source.url) === plain(/^https?:\/\//i.test(input.url) ? input.url : `https://${input.url.trim()}`)) {
			const sameGuide = input.kind === 'social' || (source.guidelineUrl ? plain(source.guidelineUrl) : '') === (input.guidelineUrl?.trim() ? plain(input.guidelineUrl) : '');
			if (sameGuide) return source;
		}
		if (input.kind === 'text' && source.text?.trim() === input.text.trim()) return source;
		if ('file' in input && source.file && source.file.size === input.file.bytes.byteLength) {
			const bytes = await sourceBytes(source).catch(() => undefined);
			if (bytes && Buffer.compare(bytes, Buffer.from(input.file.bytes)) === 0) return source;
		}
	}
	return undefined;
}

/** Decodes a file sent as base64 (a `data:` address is fine too) and checks it is small enough to come this way. */
function decoded(file: { name?: unknown; type?: unknown; base64?: unknown }): { name: string; type: string; bytes: Uint8Array } {
	const name = typeof file.name === 'string' ? file.name.trim() : '';
	if (!name) throw new Error('The file needs a name with its extension, for example "brand-guide.pdf".');
	let text = typeof file.base64 === 'string' ? file.base64.trim() : '';
	const data = text.match(/^data:([^;,]*)(;[^,]*)?,/);
	const fromData = data?.[1];
	if (data) text = text.slice(data[0].length);
	text = text.replace(/\s+/g, '');
	if (!text) throw new Error(`${name}: the file's contents are empty. Send them as base64.`);
	if (text.length > Math.ceil(MAX_INLINE / 3) * 4 + 4)
		throw new Error(
			`${name} is about ${size((text.length * 3) / 4)}; a file sent with add_source may be at most ${size(MAX_INLINE)}. Call get_upload_link and give the person the address to drop it there.`
		);
	if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(text)) throw new Error(`${name}: the contents are not valid base64.`);
	const bytes = new Uint8Array(Buffer.from(text, 'base64'));
	if (bytes.byteLength > MAX_INLINE)
		throw new Error(`${name} is ${size(bytes.byteLength)}; the limit here is ${size(MAX_INLINE)}. Call get_upload_link for bigger files.`);
	const given = typeof file.type === 'string' ? file.type.trim() : '';
	return { name, type: given || fromData || typeOfName(name), bytes };
}

/** What the add_source input describes, as a new source. Throws with what is missing. */
function newSource(input: Record<string, unknown>): NewSource {
	const kind = input.kind as SourceKind;
	const url = typeof input.url === 'string' ? input.url.trim() : '';
	const text = typeof input.text === 'string' ? input.text : '';
	if (kind === 'website' || kind === 'social') {
		if (!url) throw new Error(`A ${kind} source needs its address in url.`);
		for (const address of [url, typeof input.guideline_url === 'string' ? input.guideline_url.trim() : ''])
			if ((/^[a-z][a-z0-9+.-]*:\/\//i.test(address) && !/^https?:\/\//i.test(address)) || /^(javascript|mailto|data|file|tel):/i.test(address))
				throw new Error(`${address} is not a web address. Only http and https addresses can be read.`);
		if (kind === 'social' && input.guideline_url) throw new Error('guideline_url belongs to a website, not to a social profile.');
		return kind === 'website' ? { kind, url, guidelineUrl: typeof input.guideline_url === 'string' ? input.guideline_url : undefined } : { kind, url };
	}
	if (input.file) return fileSource(decoded(input.file as Record<string, unknown>), kind);
	if (kind === 'text') {
		if (!text.trim()) throw new Error('A text source needs the words in text (or a text file in file).');
		return { kind, text, name: typeof input.name === 'string' ? input.name : undefined };
	}
	throw new Error(`A ${kind} source is a file: send it in file (name and base64, up to ${size(MAX_INLINE)}), or call get_upload_link for the person to drop it.`);
}

/** Absolute addresses beside every file an extract names, so a caller can open them. */
function withUrls(extract: Extract, id: string, origin: string): Extract {
	const url = (file: string) => brandUrl(origin, sourceFileUrl(id, file));
	return {
		...extract,
		...(extract.fonts && { fonts: extract.fonts.map((font) => (font.file ? { ...font, url: url(font.file) } : font)) }),
		...(extract.logos && { logos: extract.logos.map((logo) => ({ ...logo, url: url(logo.file) })) }),
		...(extract.images && { images: extract.images.map((image) => ({ ...image, url: url(image.file) })) }),
		...(extract.videos && {
			videos: extract.videos.map((video) => ({ ...video, url: url(video.file), ...(video.poster && { posterUrl: url(video.poster) }) }))
		})
	};
}

/** Adds, starts reading, waits a little, and says where it stands. */
async function addAndRead(input: NewSource, wait: number, origin: string): Promise<string> {
	const before = await listSources();
	const same = await sameAs(input, before);
	if (same) {
		const draft = await loadDraft();
		return [`This is already a source, so nothing was added:`, describeSource(same, origin, draft), nextLine(before, draft)].join('\n');
	}
	const source = await addSource(input);
	void readSource(source.id, origin);
	await waitForRead(source.id, wait);
	const [sources, draft] = await Promise.all([listSources(), loadDraft()]);
	const now = sources.find((entry) => entry.id === source.id) ?? source;
	return [`Added:`, describeSource(now, origin, draft), nextLine(sources, draft)].join('\n');
}

export const intakeTools: Tool[] = [
	{
		name: 'add_source',
		description: `Add a piece of the brand's own material, for a brand that already exists: its website (with its brand-guideline site if there is one), a social profile, a text (an about page, a leaflet, notes from the person), or a small file (a PDF, an image, a logo, a video, a font file) sent as base64 up to ${size(MAX_INLINE)}. One source per call. The server reads it in the background: colours, fonts, logos, pictures, copy and facts. Waits up to wait_seconds for the reading and says what was found. For files you cannot send (too big, or only on the person's computer), call get_upload_link instead. list_sources shows how far reading is. When everything the person has is read, show them what was found and ask before calling adopt_brand.`,
		input_schema: object(
			{
				kind: { type: 'string', enum: [...SOURCE_KINDS], description: 'What it is. A file of kind "text" is kept as text; a PNG or JPEG may be given as "logo".' },
				url: { type: 'string', description: 'For a website or a social profile: its address.' },
				guideline_url: { type: 'string', description: "For a website: the address of the brand's guideline site or page, if it has one. Values there win over what the site shows." },
				text: { type: 'string', description: "For a text: the words, whole and as they stand. Never your own summary: the voice is read from the brand's own wording." },
				name: { type: 'string', description: 'For a text: what to call it in lists, for example "About us (leaflet)".' },
				file: {
					...object(
						{
							name: { type: 'string', description: 'The file name with its extension, for example "logo.svg".' },
							type: { type: 'string', description: 'The media type, for example "application/pdf". Taken from the name if left out.' },
							base64: { type: 'string', description: 'The contents as base64 (a data: address is fine too).' }
						},
						['type']
					),
					description: `For a pdf, image, video, logo, font or text file: the file itself, at most ${size(MAX_INLINE)}.`
				},
				wait_seconds: WAIT
			},
			['url', 'guideline_url', 'text', 'name', 'file', 'wait_seconds']
		),
		standalone: true,
		async run(input, { origin }) {
			if (!(SOURCE_KINDS as readonly unknown[]).includes(input.kind)) throw new Error(`kind must be one of ${SOURCE_KINDS.join(', ')}.`);
			return { text: await addAndRead(newSource(input), seconds(input.wait_seconds), origin) };
		}
	},
	{
		name: 'list_sources',
		description:
			"List the brand's sources: each with its id, kind, name, status (queued, reading, read, failed), what reading found or why it failed, and which decisions were taken from it. Changes nothing. Call it to see whether reading is done before adopt_brand, after the person used an upload link, and when you join a conversation about an existing brand.",
		input_schema: object({}),
		standalone: true,
		async run(_input, { origin }) {
			const [sources, draft] = await Promise.all([listSources(), loadDraft()]);
			if (!sources.length)
				return {
					text: [
						'No source has been added yet.',
						draft
							? `Next: "${draft.name}" was started without material. If the person has some after all (a website, guidelines, a logo, documents), add it with add_source or get_upload_link.`
							: "Next: for a brand that already exists, ask the person for its website, guidelines, logo, documents and profiles, and add them with add_source (or get_upload_link for files). For a fresh idea there is nothing to collect: call start_brand."
					].join('\n')
				};
			const count = (status: Source['status']) => sources.filter((source) => source.status === status).length;
			const tally = (['read', 'reading', 'queued', 'failed'] as const)
				.map((status) => [count(status), status] as const)
				.filter(([n]) => n)
				.map(([n, status]) => `${n} ${status}`)
				.join(', ');
			return {
				text: [
					`${sources.length} source${sources.length === 1 ? '' : 's'} (${tally}):`,
					...sources.map((source) => describeSource(source, origin, draft)),
					nextLine(sources, draft)
				].join('\n')
			};
		}
	},
	{
		name: 'get_source',
		description: `Read what was found in one source: its extract as JSON, whole or one part (${PARTS.join(', ')}). Files it names (logos, pictures, page images, font files) come with their addresses. Changes nothing. Call it to look at the material yourself, for example the text of a PDF or the colours a website uses, before talking it through with the person.`,
		input_schema: object(
			{
				id: ID,
				part: { type: 'string', enum: [...PARTS], description: 'Only this part of the extract. Leave it out for all of it.' }
			},
			['part']
		),
		standalone: true,
		async run({ id, part }: { id: string; part?: Part }, { origin }) {
			const source = await requireSource(String(id ?? '').trim());
			const draft = await loadDraft();
			const head = describeSource(source, origin, draft);
			if (!source.extract) {
				const why =
					source.status === 'failed'
						? 'Nothing was read from it. read_source_again tries once more.'
						: 'It is not read yet. Call get_source again in a little while, or list_sources.';
				return { text: `${head}\n${why}` };
			}
			if (part !== undefined && !(PARTS as readonly string[]).includes(part)) throw new Error(`part must be one of ${PARTS.join(', ')}.`);
			const extract = withUrls(source.extract, source.id, origin);
			const stale = source.status === 'failed' ? 'The last reading failed; this is what an earlier reading found.\n' : '';
			if (part) {
				const value = extract[part];
				if (value === undefined || (Array.isArray(value) && !value.length))
					return { text: `${head}\n${stale}The extract has no ${part}. Parts it has: ${PARTS.filter((name) => extract[name] !== undefined && !(Array.isArray(extract[name]) && !(extract[name] as unknown[]).length)).join(', ')}.` };
				return { text: `${head}\n${stale}${part}:\n${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}` };
			}
			return { text: `${head}\n${stale}Extract:\n${JSON.stringify(extract, null, 2)}` };
		}
	},
	{
		name: 'remove_source',
		description:
			"Take a source off the list and delete its files, for material that is wrong, outdated or not the brand's. Only after the person agreed. Decisions already taken from it stay as they are; the reply names them, and adopt_brand with redo reads them again from the sources that remain.",
		input_schema: object({ id: ID }),
		standalone: true,
		async run({ id }) {
			const wanted = String(id ?? '').trim();
			// A reading still going on clears what it writes after this itself (`readSource`).
			const source = await removeSource(wanted);
			const [sources, draft] = await Promise.all([listSources(), loadDraft()]);
			const used = usedIn(draft, source.id);
			return {
				text: [
					`Removed ${source.id} (${SOURCE_NAMES[source.kind]}, "${source.name}") and its files.`,
					used.length
						? `Decided from it, and left as they are: ${used.join(', ')}. To read these again from the other sources, call adopt_brand with redo set to them, once the person agrees.`
						: '',
					nextLine(sources, draft)
				]
					.filter(Boolean)
					.join('\n')
			};
		}
	},
	{
		name: 'read_source_again',
		description:
			'Read a source once more: after it failed for a reason that has gone (a site that was down, a reader that was missing), or when a website has changed. A website is captured anew. What the last reading found stays until the new one is done. Waits up to wait_seconds, like add_source.',
		input_schema: object({ id: ID, wait_seconds: WAIT }, ['wait_seconds']),
		standalone: true,
		async run({ id, wait_seconds }, { origin }) {
			const source = await requireSource(String(id ?? '').trim());
			const already = isReading(source.id);
			void readSource(source.id, origin);
			await waitForRead(source.id, seconds(wait_seconds));
			const [sources, draft] = await Promise.all([listSources(), loadDraft()]);
			const now = sources.find((entry) => entry.id === source.id) ?? source;
			return {
				text: [already ? 'It was already being read, so no second reading was started:' : 'Reading again:', describeSource(now, origin, draft), nextLine(sources, draft)].join(
					'\n'
				)
			};
		}
	},
	{
		name: 'get_upload_link',
		description:
			"Get an address where the person drops files themselves: material you cannot send with add_source because it is too big (over 2 MB) or only on their computer (a guideline PDF, a brand film, font files, the logo in every version). The page takes one batch of files of up to 40 MB each, works once, and expires after an hour. Give the person the address, and when they say they are done, call list_sources to see what arrived and how far reading is.",
		input_schema: object(
			{
				kind: {
					type: 'string',
					enum: [...FILE_KINDS],
					description: 'What you are asking for, if it is one thing. With "logo", a PNG or JPEG they drop is taken as a logo rather than a picture.'
				}
			},
			['kind']
		),
		standalone: true,
		async run({ kind }, { origin }) {
			if (kind !== undefined && !isFileKind(kind)) throw new Error(`kind must be one of ${FILE_KINDS.join(', ')}.`);
			const link = newUploadLink(origin, kind);
			const until = new Date(link.exp * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
			return {
				text: [
					`Upload address (works once, until ${until}): ${link.url}`,
					`Give it to the person: they open it in a browser, drop their files${kind ? ` (${kind === 'logo' ? 'logos' : `${kind} files`})` : ''} and send them. Each file becomes a source and is read at once.`,
					'Next: when they say they are done, call list_sources. If the link has run out or was used, call get_upload_link again.'
				].join('\n')
			};
		}
	}
];
