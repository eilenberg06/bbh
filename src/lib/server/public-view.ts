import type { Draft } from '#lib/brand.ts';
import { kitReason, wordLists } from '#lib/components/kit/words/words.ts';
import { publicReason } from '#lib/exports.ts';
import { SOURCE_NAMES, sourceFileUrl, type Extract, type Source } from '#lib/intake.ts';
import { lookOf } from '#lib/theme.ts';
import { maybeBrand } from './brands/context.ts';
import { loadDraft } from './draft.ts';
import { listSources } from './intake/sources.ts';

/**
 * What a published brand shows to anyone, and what it keeps for its team. Once a brand is signed
 * off its kit, its exports and some of its source files are public (`brands/access.ts`), but the
 * draft and the sources behind them hold far more than the kit shows: what the person brought
 * along, the sources' whole words, PDFs and texts, findings, proposals nobody picked. A visitor
 * who is not one of the brand's people gets the brand as the kit shows it, field by field:
 *
 * - The draft: its name, idea, strategy, decisions and reasons, where each decision came from,
 *   and the sign-off, as the kit's pages show them. Of what the person brought along
 *   (`material`) only the sentences the Voice page quotes as words to use or avoid; no open
 *   proposals, no value candidates, no steps marked for a second look, no accepted findings.
 * - The sources: what the kit reads of them (facts, colours, fonts, pictures, films, logos, copy,
 *   shape and motion), never their words beyond those same quoted sentences, nor what reading
 *   them noted. A document (a PDF or a text) keeps only what was read from it as values: not the
 *   file, not its pages or the pictures and logos cut from them, and a text source is not named
 *   by its first words.
 * - The files: a source file is public only if it is one of the pictures, films, logos or fonts
 *   the public kit shows (`isPublicFile`). Nothing that came out of a document is.
 *
 * Members, our team and the brand's MCP clients get everything, as before.
 */

/** Who is looking at a brand's pages: anyone (a published kit), one of the brand's people, or our team. */
export type Viewer = 'public' | 'member' | 'admin';

/** Who is looking, from the brand context: only a request let in because the brand is published is the public. */
export function viewer(): Viewer {
	const access = maybeBrand()?.access;
	if (access === 'admin') return 'admin';
	// Outside a request (a test, a background job) and for MCP clients and signed links: the brand's own.
	return access === 'public' ? 'public' : 'member';
}

/** Kinds of source that are documents: their words and files stay with the team. */
const DOCUMENTS = new Set<Source['kind']>(['pdf', 'text']);

/**
 * The draft as an export may carry it for whoever asks. Every file leaves the server, so a chosen
 * option's reason never compares with options that are gone nor speaks to the person
 * (`publicReason`); for the public, the draft is the public kit's (`publicDraft`), without the
 * competitors, and a reason that names them or speaks as the assistant is left out, as the kit's
 * pages leave it out (`kitReason`).
 */
export function exportDraft(draft: Draft): Draft {
	const team = viewer() !== 'public';
	const reasons = Object.fromEntries(
		Object.entries(draft.reasons ?? {}).map(([step, given]) => {
			const reason = publicReason(given?.reason);
			return [step, given && { ...given, reason: team ? reason : kitReason(reason, draft, false) }];
		})
	) as Draft['reasons'];
	if (team) return { ...draft, reasons };
	return { ...publicDraft(draft), strategy: { ...draft.strategy, competitors: [] }, reasons };
}

/** The sentences of a text that say which words to use or avoid, as the Voice page quotes them; empty if none. */
export function quotedOnly(text: string | undefined): string {
	if (!text?.trim()) return '';
	const { use, avoid } = wordLists([{ text, from: '' }]);
	return [...new Set([...use, ...avoid].map((term) => term.quote))].join('\n');
}

/** The draft as the public kit shows it (see above). */
export function publicDraft(draft: Draft): Draft {
	// Who accepted a finding and who signed off name a member's account: never for the public.
	const { accepted: _accepted, acceptedBy: _acceptedBy, published, ...rest } = draft;
	return {
		...rest,
		...(published ? { published: { at: published.at } } : {}),
		material: quotedOnly(draft.material),
		candidates: [],
		options: {},
		stale: []
	};
}

function publicExtract(extract: Extract, document: boolean): Extract {
	const text = quotedOnly(extract.text);
	return {
		summary: '',
		notes: [],
		...(text ? { text } : {}),
		...(extract.facts ? { facts: extract.facts } : {}),
		...(extract.colors ? { colors: extract.colors } : {}),
		// A document's font files are public only where the brand's look uses them (`isPublicFile`).
		...(extract.fonts ? { fonts: document ? extract.fonts.map(({ file: _file, ...font }) => font) : extract.fonts } : {}),
		...(extract.radii ? { radii: extract.radii } : {}),
		...(extract.shadows ? { shadows: extract.shadows } : {}),
		...(extract.motion ? { motion: extract.motion } : {}),
		...(document
			? {}
			: {
					...(extract.logos ? { logos: extract.logos } : {}),
					...(extract.images ? { images: extract.images } : {}),
					...(extract.videos ? { videos: extract.videos } : {}),
					...(extract.copy ? { copy: extract.copy } : {})
				})
	};
}

/** A source as the public kit shows it (see above). */
export function publicSource(source: Source): Source {
	const document = DOCUMENTS.has(source.kind);
	const text = quotedOnly(source.text);
	return {
		id: source.id,
		kind: source.kind,
		name: source.kind === 'text' ? SOURCE_NAMES.text : source.name,
		addedAt: source.addedAt,
		status: source.status,
		...(source.url && (source.kind === 'website' || source.kind === 'social') ? { url: source.url } : {}),
		...(source.file && !document ? { file: source.file } : {}),
		...(text ? { text } : {}),
		...(source.extract ? { extract: publicExtract(source.extract, document) } : {}),
		...(source.generated ? { generated: { ...source.generated, prompt: '' } } : {})
	};
}

export const publicSources = (sources: Source[]): Source[] => sources.map(publicSource);

/** The brand's sources as whoever is looking may see them. */
export async function visibleSources(): Promise<Source[]> {
	const sources = await listSources();
	return viewer() === 'public' ? publicSources(sources) : sources;
}

/** A file address with every part decoded, so two spellings of the same file compare equal. */
function plainAddress(address: string): string {
	try {
		return address.split('/').map(decodeURIComponent).join('/');
	} catch {
		return address;
	}
}

/**
 * The source files the public kit shows: the uploaded pictures, films, logos and fonts, what was
 * read out of them and out of websites (pictures with their previews, films with their posters,
 * logos, font files), and the font files the brand's look loads. As addresses, `/sources/<id>/...`.
 */
export function publicFiles(draft: Draft | null, sources: Source[]): Set<string> {
	const files = new Set<string>();
	const add = (id: string, file: string | undefined) => {
		if (file) files.add(plainAddress(sourceFileUrl(id, file)));
	};
	for (const source of publicSources(sources)) {
		add(source.id, source.file?.path);
		const extract = source.status === 'read' ? source.extract : undefined;
		for (const image of extract?.images ?? []) {
			add(source.id, image?.file);
			add(source.id, image?.preview);
		}
		for (const video of extract?.videos ?? []) {
			add(source.id, video?.file);
			add(source.id, video?.poster);
		}
		for (const logo of extract?.logos ?? []) add(source.id, logo?.file);
		for (const font of extract?.fonts ?? []) add(source.id, font?.file);
	}
	if (draft) {
		const { fonts } = lookOf(draft);
		for (const face of [fonts.heading, fonts.body, fonts.mono])
			for (const file of face?.files ?? []) if (file.url?.startsWith('/sources/')) files.add(plainAddress(file.url.replace(/[?#].*$/, '')));
	}
	return files;
}

/** Whether a file of a source is one the public kit shows (see `publicFiles`). */
export async function isPublicFile(sourceId: string, path: string): Promise<boolean> {
	const [draft, sources] = await Promise.all([loadDraft(), listSources()]);
	return publicFiles(draft ?? null, sources).has(plainAddress(sourceFileUrl(sourceId, path)));
}

/** The draft as whoever is looking may see it. */
export async function visibleDraft(): Promise<Draft | null> {
	const draft = (await loadDraft()) ?? null;
	return draft && viewer() === 'public' ? publicDraft(draft) : draft;
}
