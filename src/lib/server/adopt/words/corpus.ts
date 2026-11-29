import type { Extract, Source } from '#lib/intake.ts';
import type { Evidence } from '../index.ts';

/**
 * The words of all sources, gathered into one document for Claude to read, and kept apart in a
 * second form to check Claude's answer against. Each source is a labelled block (`S1`, `S2`, ...)
 * so an answer can say where it came from, and the labels map back to source ids.
 *
 * Two texts are kept because not everything in the document is the brand's own words: the capture
 * of a website may carry an earlier reading of its voice and imagery by a model. That reading helps
 * Claude, but a quote is only proof of what the brand says if it is in `verifiable`.
 */

export type Copy = { headlines: string[]; body: string[]; buttons: string[] };

export type Corpus = {
	/** The document Claude reads: every source as a `<source>` block. */
	document: string;
	/** The brand's own words only, normalised (`normalise`), for checking quotes. */
	verifiable: string;
	/** Everything in the document, normalised, including earlier model readings. */
	everything: string;
	/** Source label (`S1`) to source id. */
	labels: Map<string, string>;
	/** All lines of copy, deduplicated, in the order the sources list them. */
	copy: Copy;
	/** Running texts (pasted texts, PDF text, page text), for the plain reading of the voice. */
	texts: string[];
	/** Descriptions of the brand's pictures (alt texts, captions), and how many pictures had none. */
	pictures: { described: string[]; undescribed: number };
	/** An earlier reading of the imagery made when the website was captured, if there is one. */
	imagery?: { summary: string; attributes: string[] };
	/** An earlier reading of the voice made when the website was captured. Its quotes are the site's words. */
	voice: { trait: string; description: string; quotes: string[] }[];
	/** Ids of the sources that contributed any words. */
	sources: string[];
	/** Whether there is anything for strategy, values or voice to be read from. */
	hasWords: boolean;
	/** True if the document was cut to fit. */
	truncated: boolean;
};

/** About 20,000 tokens: enough for a site, a guideline and a few documents, small enough to stay focused. */
// The model's cost grows with every source (7,500 input tokens for 3 sources, 20,600 for 30 before
// these caps), while a brand's voice and strategy are clear long before that: each source gives at
// most a few pages' worth, and the whole material at most about ten thousand tokens.
export const MAX_DOCUMENT = 40_000;
const MAX_PER_TEXT = 8_000;
const MAX_PER_SOURCE = 8_000;

/**
 * Lower case, straight quotes, plain dashes, single spaces, no HTML entities for `&`: the form in
 * which a quote and the material are compared. Claude often straightens a curly apostrophe or
 * changes a dash; that is not a misquote.
 */
export function normalise(text: string): string {
	return text
		.replace(/&amp;/gi, '&')
		.replace(/[‘’‚‛′`´]/g, "'")
		.replace(/[“”„‟″«»]/g, '"')
		.replace(/[‐-―−]/g, '-')
		.replace(/ /g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

/**
 * True if the quote stands in the text (both normalised). A quote may skip words with an ellipsis;
 * then every piece must stand in the text. Quotes shorter than four characters prove nothing.
 */
export function quoted(text: string, quote: string): boolean {
	const pieces = normalise(quote)
		.replace(/^["']+|["']+$/g, '')
		.split(/\s*(?:\.\.\.|…|\[\.\.\.\])\s*/)
		.map((piece) => piece.replace(/^[\s"',;:.]+|[\s"',;:.]+$/g, ''))
		.filter((piece) => piece.length > 0);
	if (!pieces.length || pieces.join('').length < 4) return false;
	return pieces.every((piece) => text.includes(piece));
}

/** A block of material must not be able to close its own tag and speak as the prompt. */
export const fenced = (text: string) => text.replace(/<(\/?)(source)/gi, '‹$1$2');

const clean = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

/** The page part of an address, if it is on the same site as `base`: `/about.html`. */
function pageName(url: string, base: string | undefined): string {
	try {
		const page = new URL(url);
		const home = base ? new URL(base) : undefined;
		if (home && page.host === home.host) return page.pathname + page.search || '/';
		return page.host + page.pathname;
	} catch {
		return url;
	}
}

function lines(title: string, list: string[]): string[] {
	return list.length ? [`${title}:`, ...list.map((line) => `- ${line}`)] : [];
}

/** Adds lines of copy to the shared list once each. */
function collect(into: Copy, seen: Set<string>, from: Partial<Copy>) {
	for (const key of ['headlines', 'body', 'buttons'] as const)
		for (const line of from[key] ?? []) {
			const text = clean(line);
			const id = normalise(text);
			if (!text || seen.has(`${key}:${id}`)) continue;
			seen.add(`${key}:${id}`);
			into[key].push(text);
		}
}

function factLines(facts: Extract['facts']): string[] {
	if (!facts) return [];
	const out: string[] = [];
	if (facts.name) out.push(`Name: ${facts.name}`);
	if (facts.tagline) out.push(`Tagline: ${facts.tagline}`);
	if (facts.description) out.push(`Description: ${facts.description}`);
	if (facts.handles?.length) out.push(`Accounts: ${facts.handles.join(', ')}`);
	return out.length ? ['Facts the source states:', ...out.map((line) => `- ${line}`)] : [];
}

/** Gathers the words of every read source. Pure: it reads only what `evidence` holds. */
export function buildCorpus(evidence: Pick<Evidence, 'extracts' | 'captured' | 'draft'>): Corpus {
	const labels = new Map<string, string>();
	const copy: Copy = { headlines: [], body: [], buttons: [] };
	const seen = new Set<string>();
	const texts: string[] = [];
	const described: string[] = [];
	let undescribed = 0;
	const verifiable: string[] = [];
	const modelOnly: string[] = [];
	const blocks: string[] = [];
	const contributing: string[] = [];
	const voice: Corpus['voice'] = [];
	let imagery: Corpus['imagery'];
	let facts = 0;
	const captured = evidence.captured;

	evidence.extracts.forEach(({ source, extract }, i) => {
		const label = `S${i + 1}`;
		labels.set(label, source.id);
		const body: string[] = [];
		const own = (text: string) => (verifiable.push(text), text);

		const stated = factLines(extract.facts);
		facts += stated.length;
		body.push(...stated.map(own));
		const isCapture = captured && captured.source.id === source.id;

		if (isCapture) body.push(...capturedLines(captured, source, copy, seen, own, described, voice, modelOnly));
		else if (extract.copy) {
			collect(copy, seen, extract.copy);
			body.push(
				...lines('Headlines', extract.copy.headlines.map(clean).filter(Boolean)).map(own),
				...lines('Body text', extract.copy.body.map(clean).filter(Boolean)).map(own),
				...lines('Buttons and links', extract.copy.buttons.map(clean).filter(Boolean)).map(own)
			);
		}

		if (extract.text?.trim()) {
			const text = extract.text.trim().slice(0, MAX_PER_TEXT);
			texts.push(text);
			body.push('Text:', own(text));
		}

		for (const image of extract.images ?? []) {
			const words = clean(image.alt);
			if (words) {
				described.push(words);
				body.push(own(`Picture (${image.width} x ${image.height}${image.where ? `, ${image.where}` : ''}): "${words}"`));
			} else undescribed++;
		}
		if (extract.videos?.length) body.push(`Films: ${extract.videos.length}, without descriptions.`);

		if (isCapture && captured.brand.imagery) {
			imagery = captured.brand.imagery.value;
			const line = `An earlier reading of the site's imagery by a model, from screenshots (not the brand's words): ${imagery.summary} Attributes: ${imagery.attributes.join(', ')}.`;
			modelOnly.push(line);
			body.push(line);
		}

		if (!body.length) return;
		// Line by line up to the source's share; the first lines (facts, headlines) say the most.
		let room = MAX_PER_SOURCE;
		const kept: string[] = [];
		for (const line of body) {
			if (line.length > room) {
				kept.push(`[${source.kind === 'website' ? 'The rest of this site' : 'The rest of this source'} was left out to keep the material short.]`);
				break;
			}
			kept.push(line);
			room -= line.length + 1;
		}
		body.splice(0, body.length, ...kept);
		contributing.push(source.id);
		const head = `<source id="${label}" kind="${source.kind}" name="${fenced(clean(source.name)).replace(/"/g, "'")}"${source.url ? ` address="${fenced(source.url)}"` : ''}>`;
		blocks.push([head, ...body.map(fenced), '</source>'].join('\n'));
	});

	let document = blocks.join('\n\n');
	const truncated = document.length > MAX_DOCUMENT;
	if (truncated) document = `${document.slice(0, MAX_DOCUMENT)}\n[The material was cut here to fit.]`;
	const words = normalise(verifiable.join('\n'));
	return {
		document,
		verifiable: words,
		everything: normalise([words, ...modelOnly].join('\n')),
		labels,
		copy,
		texts,
		pictures: { described: [...new Set(described)], undescribed },
		imagery,
		voice,
		sources: contributing,
		hasWords: facts > 0 || texts.length > 0 || copy.headlines.length + copy.body.length > 0,
		truncated
	};
}

/** The captured website: its copy page by page, the guideline's rules, the pictures' alt texts, an earlier voice reading. */
function capturedLines(
	captured: NonNullable<Evidence['captured']>,
	source: Source,
	copy: Copy,
	seen: Set<string>,
	own: (text: string) => string,
	described: string[],
	voice: Corpus['voice'],
	modelOnly: string[]
): string[] {
	const { brand } = captured;
	const base = brand.meta.url || source.url;
	const guideline = [brand.meta.guidelineUrl, source.guidelineUrl].filter(Boolean).map((url) => pageName(url!, base));
	const titles = new Map(brand.meta.pages.map((page) => [pageName(page.url, base), clean(page.title)]));
	const pages = new Map<string, Copy>();
	const add = (kind: keyof Copy, entries: { value: string; evidence: { page: string }[] }[]) => {
		for (const entry of entries) {
			const page = pageName(entry.evidence[0]?.page ?? base, base);
			if (!pages.has(page)) pages.set(page, { headlines: [], body: [], buttons: [] });
			pages.get(page)![kind].push(clean(entry.value));
		}
	};
	add('headlines', brand.copy.headlines);
	add('body', brand.copy.body);
	add('buttons', brand.copy.buttons);

	const out: string[] = [];
	for (const [page, found] of pages) {
		collect(copy, seen, found);
		const title = titles.get(page);
		out.push(`Page ${page}${title ? ` ("${title}")` : ''}${guideline.includes(page) ? ', the brand guideline page' : ''}:`);
		out.push(
			...lines('Headlines', found.headlines.filter(Boolean)).map(own),
			...lines('Body text', found.body.filter(Boolean)).map(own),
			...lines('Buttons and links', found.buttons.filter(Boolean)).map(own)
		);
	}
	if (brand.guidelineRules?.length)
		out.push(...lines('Rules the guideline states', brand.guidelineRules.map((rule) => clean(rule.text))).map(own));
	for (const image of brand.assets.images) {
		const words = clean(image.value.alt);
		if (!words) continue;
		described.push(words);
		out.push(own(`Picture on the site (${image.value.width} x ${image.value.height}): "${words}"`));
	}
	if (brand.voice.length) {
		out.push("An earlier reading of the site's voice by a model (the descriptions are its words, the quotes are the site's):");
		for (const entry of brand.voice) {
			const quotes = entry.value.quotes.map((quote) => clean(quote.text)).filter(Boolean);
			voice.push({ trait: clean(entry.value.trait), description: clean(entry.value.description), quotes });
			const line = `- ${clean(entry.value.trait)}: ${clean(entry.value.description)}`;
			modelOnly.push(line);
			out.push(line, ...quotes.map((quote) => own(`  quote: "${quote}"`)));
		}
	}
	return out;
}
