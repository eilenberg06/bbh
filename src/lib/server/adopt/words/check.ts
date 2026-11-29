import { STRATEGY_FIELDS, type Competitor, type Imagery, type Origin, type Strategy, type Value, type Voice } from '#lib/brand.ts';
import type { Reading, StrategyReading, ValuesReading } from '../index.ts';
import { normalise, quoted, type Corpus } from './corpus.ts';
import { carryForbidden, forbiddenWords, plainVoice } from './plain.ts';
import type { Basis, ModelReading, Sample } from './prompt.ts';

/**
 * Claude's answer, checked against the material and turned into readings. Nothing Claude writes is
 * taken on trust: an answer stands only if a quote that backs it is really in the material; a
 * competitor only if the material names it; a hex value only if the material writes it; a sample
 * line counts as the brand's own only if it is there word for word. Confidence follows the basis:
 * said outright is high, read between the lines is low, so the audit asks the person to confirm it.
 *
 * Pure: no model, no files. The plain reading of the voice for when there is no model is here too,
 * so both ways end in the same shape.
 */

/** Said in so many words, and backed by a quote that is in the material. */
export const STATED = 0.9;
/** The brand's own list of values: stated, but the keywords are read from them. */
export const STATED_VALUES = 0.85;
/** Read between the lines: below `CONFIDENT`, so the person confirms it. */
export const IMPLIED = 0.45;
/** A plain count of habits, or a reading whose quotes could not be found. */
export const UNSURE = 0.3;

const trim = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const list = (value: unknown) => (Array.isArray(value) ? value.map(trim).filter(Boolean) : []);
const isBasis = (value: unknown): value is Basis => value === 'stated' || value === 'implied' || value === 'none';
const basisOf = (value: unknown): Basis => (isBasis(value) ? value : 'none');

/** Source ids for the labels Claude cited; labels it made up are dropped. */
function idsOf(corpus: Corpus, labels: unknown[]): string[] {
	const ids = labels.map(trim).flatMap((label) => {
		const id = corpus.labels.get(label.toUpperCase()) ?? corpus.labels.get(label);
		return id ? [id] : [];
	});
	return [...new Set(ids)];
}

const origin = (corpus: Corpus, cited: string[], confidence: number, note: string): Origin => ({
	from: 'captured',
	sources: cited.length ? cited : corpus.sources,
	confidence,
	note
});

/** "a, b and c". */
const named = (fields: string[]) =>
	fields.length > 1 ? `${fields.slice(0, -1).join(', ')} and ${fields[fields.length - 1]}` : (fields[0] ?? '');

/** Hex values that the material does not write are dropped from a competitor's colours: they come from Claude's memory. */
function honestColors(colors: string, corpus: Corpus): string {
	const text = trim(colors);
	if (!text) return 'unknown';
	const hexes = text.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
	const invented = hexes.filter((hex) => !corpus.verifiable.includes(hex.toLowerCase()));
	if (!invented.length) return text;
	const left = invented
		.reduce((rest, hex) => rest.replace(hex, ''), text)
		.replace(/\(\s*\)/g, '')
		.replace(/\s+([,.)])/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
	return /[\p{L}]{3,}/u.test(left) ? left : 'unknown';
}

export function strategyReading(model: ModelReading['strategy'] | undefined, corpus: Corpus): StrategyReading | undefined {
	if (!model) return undefined;
	const strategy: Partial<Strategy> = {};
	const stated: string[] = [];
	const implied: string[] = [];
	const unbacked: string[] = [];
	const cited: string[] = [];
	const proof: string[] = [];

	for (const field of ['purpose', 'mission', 'vision', 'audience', 'positioning'] as const) {
		const section = model[field];
		const answer = trim(section?.answer);
		const basis = basisOf(section?.basis);
		if (basis === 'none' || !answer) continue;
		const backed = list(section.quotes).filter((quote) => quoted(corpus.verifiable, quote));
		if (!backed.length) {
			unbacked.push(field);
			continue;
		}
		strategy[field] = answer;
		(basis === 'stated' ? stated : implied).push(field);
		cited.push(...idsOf(corpus, section.sources ?? []));
		if (proof.length < 3) proof.push(`${field}: "${backed[0]}"`);
	}

	const competitors: Competitor[] = [];
	const seen = new Set<string>();
	if (basisOf(model.competitors?.basis) !== 'none')
		for (const item of model.competitors?.items ?? []) {
			const name = trim(item?.name);
			// The material must name the competitor; a line that names it is enough proof.
			if (!name || seen.has(name.toLowerCase()) || !corpus.verifiable.includes(normalise(name))) continue;
			seen.add(name.toLowerCase());
			competitors.push({ name, colors: honestColors(item.colors, corpus), note: trim(item.note) });
			cited.push(...idsOf(corpus, [item.source]));
		}
	if (competitors.length) {
		strategy.competitors = competitors;
		stated.push('competitors');
	} else if (model.competitors?.items?.length && basisOf(model.competitors.basis) !== 'none') unbacked.push('competitors');

	const personality = model.personality;
	const words = list(personality?.words).map((word) => word.toLowerCase());
	if (basisOf(personality?.basis) !== 'none' && words.length) {
		const backed = list(personality.quotes).filter((quote) => quoted(corpus.verifiable, quote));
		if (backed.length) {
			strategy.personality = [...new Set(words)].slice(0, 5);
			(personality.basis === 'stated' ? stated : implied).push('personality');
			cited.push(...idsOf(corpus, personality.sources ?? []));
		} else unbacked.push('personality');
	}

	const filled = [...stated, ...implied];
	if (!filled.length) return undefined;
	const open = STRATEGY_FIELDS.filter((field) => !filled.includes(field) && !unbacked.includes(field));
	const note = [
		stated.length ? `Stated in the material: ${named(stated)}.` : '',
		implied.length ? `Read between the lines, to confirm: ${named(implied)}.` : '',
		open.length ? `Not answered by the material: ${named(open)}.` : '',
		unbacked.length ? `Left out because no line of the material backs it: ${named(unbacked)}.` : '',
		proof.length ? `For example ${proof.join('; ')}.` : ''
	]
		.filter(Boolean)
		.join(' ');
	return {
		area: 'strategy',
		strategy,
		// One origin for the whole strategy: as sure as its least sure section.
		origin: origin(corpus, [...new Set(cited)], implied.length ? IMPLIED : STATED, note)
	};
}

export function valuesReading(model: ModelReading['values'] | undefined, corpus: Corpus): ValuesReading | undefined {
	const basis = basisOf(model?.basis);
	if (!model || basis === 'none') return undefined;
	const values: Value[] = [];
	const cited: string[] = [];
	const seen = new Set<string>();
	let dropped = 0;
	for (const item of model.items ?? []) {
		const value = trim(item?.value);
		const meaning = trim(item?.meaning);
		if (!value || !meaning || seen.has(value.toLowerCase())) continue;
		if (!quoted(corpus.verifiable, item.quote)) {
			dropped++;
			continue;
		}
		seen.add(value.toLowerCase());
		const keywords = [...new Set(list(item.keywords).map((word) => word.toLowerCase()))].slice(0, 5);
		values.push({ value, meaning, keywords: keywords.length ? keywords : [value.toLowerCase()] });
		cited.push(...idsOf(corpus, [item.source]));
	}
	if (!values.length) return undefined;
	const skipped = dropped ? ` ${dropped} more ${dropped === 1 ? 'was' : 'were'} left out because no line of the material backs ${dropped === 1 ? 'it' : 'them'}.` : '';
	// A list of three or more values the brand gives itself is its decision; fewer is not a list.
	if (basis === 'stated' && values.length >= 3)
		return {
			area: 'values',
			values,
			approved: true,
			origin: origin(
				corpus,
				[...new Set(cited)],
				STATED_VALUES,
				`The material states its values: ${values.map((entry) => entry.value).join(', ')}. The keywords are read from them.${skipped}`
			)
		};
	return {
		area: 'values',
		values: values.slice(0, 10),
		approved: false,
		origin: origin(
			corpus,
			[...new Set(cited)],
			IMPLIED,
			`${basis === 'stated' ? 'The material names only a few values' : 'The material states no values'}; these are candidates read from it, for the person to pick from.${skipped}`
		)
	};
}

/** A sample counts as the brand's own line only if it stands in the material word for word. */
const own = (sample: Sample | undefined, corpus: Corpus) => !!sample && sample.verbatim === true && quoted(corpus.verifiable, sample.text);

export function voiceReading(model: ModelReading['voice'] | undefined, corpus: Corpus, name: string): Reading<'voice'> | undefined {
	const basis = basisOf(model?.basis);
	if (!model || basis === 'none') return undefined;
	const traits = (model.traits ?? [])
		.map((entry) => ({ trait: trim(entry?.trait), description: trim(entry?.description), quote: trim(entry?.quote) }))
		.filter((entry) => entry.trait && entry.description);
	const backedTraits = traits.filter((entry) => quoted(corpus.verifiable, entry.quote)).length;
	if (traits.length < 3) return undefined;

	// A sample that is missing is taken from the plain reading: the brand's own lines.
	const plain = plainVoice(corpus.copy, corpus.texts, corpus.verifiable);
	const fallback = 'voice' in plain ? plain.voice.samples : undefined;
	const pick = (key: 'headline' | 'body' | 'button') => trim(model.samples?.[key]?.text) || fallback?.[key] || '';
	const samples = { headline: pick('headline'), body: pick('body'), button: pick('button') };
	if (!samples.headline || !samples.body || !samples.button) return undefined;
	const verbatim = (['headline', 'body', 'button'] as const).filter((key) =>
		trim(model.samples?.[key]?.text) ? own(model.samples[key], corpus) : quoted(corpus.verifiable, samples[key])
	);

	const described = basis === 'stated' && list(model.quotes).some((quote) => quoted(corpus.verifiable, quote));
	const confidence = described ? STATED : backedTraits >= 2 ? IMPLIED : UNSURE;
	const voice: Voice = {
		traits: carryForbidden(
			traits.slice(0, 5).map(({ trait, description }) => ({ trait, description })),
			forbiddenWords(corpus.verifiable)
		),
		samples
	};
	const written = (['headline', 'body', 'button'] as const).filter((key) => !verbatim.includes(key));
	const lines = verbatim.length
		? `The ${named(verbatim)} ${verbatim.length === 1 ? 'is' : 'are'} the brand's own words${written.length ? `; the ${named(written)} ${written.length === 1 ? 'is' : 'are'} written in its voice` : ''}.`
		: 'The samples are written in its voice.';
	const how = described
		? `The material describes its own voice: "${list(model.quotes).find((quote) => quoted(corpus.verifiable, quote))}".`
		: `Read from how the brand writes${backedTraits < 2 ? ', with little copy to go on' : ''}.`;
	return {
		area: 'voice',
		value: voice,
		title: `${name}'s own voice`,
		reason: `${how} ${lines}`,
		origin: origin(corpus, idsOf(corpus, model.sources ?? []), confidence, `${how} Traits: ${voice.traits.map((entry) => entry.trait).join(', ')}. ${lines}`)
	};
}

/** The voice without Claude: counted habits, the brand's own lines. Always unsure. */
export function plainVoiceReading(corpus: Corpus, name: string, why: string): Reading<'voice'> | { missing: string } {
	const plain = plainVoice(corpus.copy, corpus.texts, corpus.verifiable);
	if ('missing' in plain) return plain;
	return {
		area: 'voice',
		value: plain.voice,
		title: `${name}'s copy, counted`,
		reason: `${why} A simple count of the brand's copy, to confirm. ${plain.note}`,
		origin: origin(corpus, [], UNSURE, `${why} ${plain.note}`)
	};
}

export function imageryReading(model: ModelReading['imagery'] | undefined, corpus: Corpus, name: string): Reading<'imagery'> | undefined {
	const basis = basisOf(model?.basis);
	if (!model || basis === 'none') return undefined;
	const summary = trim(model.summary);
	const attributes = [...new Set(list(model.attributes))].slice(0, 6);
	if (!summary || attributes.length < 3) return undefined;
	const quotes = list(model.quotes);
	const own = quotes.some((quote) => quoted(corpus.verifiable, quote));
	const anything = own || quotes.some((quote) => quoted(corpus.everything, quote));
	// With nothing to look at (no picture, no description, no earlier reading), there is no imagery to read.
	if (!corpus.pictures.described.length && !corpus.imagery && !own) return undefined;
	const confidence = basis === 'stated' && own ? STATED : anything ? IMPLIED : UNSURE;
	const value: Imagery = { summary, attributes };
	const from = [
		corpus.pictures.described.length
			? `${corpus.pictures.described.length} picture description${corpus.pictures.described.length === 1 ? '' : 's'}`
			: '',
		corpus.imagery ? 'the reading of the site\'s screenshots' : '',
		basis === 'stated' && own ? 'what the material says about its pictures' : ''
	].filter(Boolean);
	const reason = `Read from ${from.length ? named(from) : 'the material'}${confidence < IMPLIED ? '; no line of the material could be matched to it' : ''}.`;
	return {
		area: 'imagery',
		value,
		title: `${name}'s pictures`,
		reason,
		origin: origin(corpus, idsOf(corpus, model.sources ?? []), confidence, `${reason} ${attributes.join(', ')}.`)
	};
}

/** The imagery the capture read from the website's screenshots, for when Claude cannot read it now. */
export function capturedImageryReading(corpus: Corpus, name: string, why: string): Reading<'imagery'> | undefined {
	const imagery = corpus.imagery;
	if (!imagery?.summary || imagery.attributes.length < 3) return undefined;
	return {
		area: 'imagery',
		value: { summary: imagery.summary, attributes: imagery.attributes.slice(0, 6) },
		title: `${name}'s pictures`,
		reason: `${why} This is the reading made from the website's screenshots when it was captured.`,
		origin: origin(corpus, [], IMPLIED, `${why} Read from the website's screenshots when it was captured.`),
		// Decided at its low confidence, so the brand's own pictures show; the audit asks to confirm it.
		settle: true
	};
}
