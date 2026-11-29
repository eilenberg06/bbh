import type { Finding } from '#lib/audit.ts';
import { CONFIDENT, STEPS, STRATEGY_FIELDS, type Competitor, type Draft, type Origin, type Step, type Strategy, type Value } from '#lib/brand.ts';

/**
 * The words and small decisions of the studio's Strategy and Values panels: what each strategy
 * section asks for, what the reading of the material said about each section, how an edit in
 * progress survives a refresh of the state, and when a pick of values is complete enough to send.
 * Nothing here touches the page, so it is tested on its own.
 */

export type Field = (typeof STRATEGY_FIELDS)[number];
export type TextField = Exclude<Field, 'competitors' | 'personality'>;

export const TEXT_FIELDS = ['purpose', 'mission', 'vision', 'audience', 'positioning'] as const satisfies readonly TextField[];

/** What each section is called, what it asks, and an answer that would do, from a brand that is not this one. */
export const SECTIONS: Record<Field, { title: string; asks: string; example: string }> = {
	purpose: {
		title: 'Purpose',
		asks: 'Why the brand exists beyond making money: the change it wants for its people.',
		example: 'Good tools should be worked, not owned: every tool we keep in use is one that does not have to be built.'
	},
	mission: {
		title: 'Mission',
		asks: 'What the company does today, for whom, and how.',
		example: 'We rent serviced professional power tools by the month to tradespeople in German cities, with a swap whenever the job changes.'
	},
	vision: {
		title: 'Vision',
		asks: 'The future it works towards: what is different if it succeeds.',
		example: 'A city where nobody buys a tool they will use four times, and a drill lasts thirty years.'
	},
	audience: {
		title: 'Audience',
		asks: 'One core group: who they are, their situation, and what they need or are tired of.',
		example: 'Trade businesses of one to ten people who need professional tools sometimes, are short on storage and tired of cheap tools that fail.'
	},
	positioning: {
		title: 'Positioning',
		asks: 'What sets it apart from the alternatives. For [audience] who [need], [name] is the [category] that [difference], unlike [alternative].',
		example: 'For people who need professional tools sometimes, this is the tool shed that is always serviced and never full, unlike a hire counter.'
	},
	competitors: {
		title: 'Competitors',
		asks: 'The two to five closest alternatives, with their main colours. The colour step places the brand close to them or apart.',
		example: 'Hilti Fleet Management · signal red #D2051E on white · enterprise contracts, out of reach for small firms'
	},
	personality: {
		title: 'Personality',
		asks: 'Three to five adjectives for the brand as if it were a person.',
		example: 'down-to-earth, competent, dry-humoured'
	}
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- what the reading said

/** How the material answered a section: said outright, read between the lines, not at all, or read but not backed by a line. */
export type Basis = 'stated' | 'implied' | 'open' | 'unbacked';

export type StrategyReading = {
	/** The sections the note speaks about. A section it does not name is missing here. */
	basis: Partial<Record<Field, Basis>>;
	/** The line of the material that backs a section, where the note quotes one. */
	quotes: Partial<Record<Field, string>>;
	/** False when the note is not in the shape `adopt_brand` writes; show it whole then. */
	understood: boolean;
};

const isField = (word: string): word is Field => (STRATEGY_FIELDS as readonly string[]).includes(word);

/** "purpose, mission and vision" back into its fields. */
function fieldsOf(list: string): Field[] {
	return list
		.split(/,\s*|\s+and\s+/)
		.map((word) => word.trim().toLowerCase())
		.filter(isField);
}

const LEADS: [Basis, RegExp][] = [
	['stated', /Stated in the material: ([a-z ,]+)\./],
	['implied', /Read between the lines, to confirm: ([a-z ,]+)\./],
	['open', /Not answered by the material: ([a-z ,]+)\./],
	['unbacked', /Left out because no line of the material backs it: ([a-z ,]+)\./]
];

/**
 * Reads the note `adopt_brand` leaves on the strategy's origin (see `strategyReading` in
 * `adopt/words/check.ts`): which sections were stated, which read between the lines, which the
 * material left open, and the quotes it gives as proof.
 */
export function readStrategyNote(note: string | undefined): StrategyReading {
	const reading: StrategyReading = { basis: {}, quotes: {}, understood: false };
	if (!note) return reading;
	for (const [basis, lead] of LEADS) {
		const match = note.match(lead);
		if (!match) continue;
		reading.understood = true;
		for (const field of fieldsOf(match[1])) reading.basis[field] = basis;
	}
	const example = note.indexOf('For example ');
	if (example >= 0)
		for (const [, field, quote] of note.slice(example).matchAll(/([a-z]+): "([^"]+)"/g))
			if (isField(field)) reading.quotes[field] = quote;
	return reading;
}

/** The strategy's origin, if it was read from the material. */
export const capturedStrategy = (draft: Draft | null): Origin | undefined =>
	draft?.origins?.strategy?.from === 'captured' ? draft.origins.strategy : undefined;

/** "from leaflet.txt and lumen-rye.de", from the source ids of an origin. */
export function fromSources(ids: string[], sources: { id: string; name: string }[]): string {
	const names = [...new Set(ids.map((id) => sources.find((source) => source.id === id)?.name).filter((name): name is string => !!name))];
	if (!names.length) return '';
	return `from ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}`;
}

export const isSure = (origin: Origin) => origin.confidence >= CONFIDENT;

// ---------------------------------------------------------------- findings next to their section

/** The open findings of the strategy, each beside the section it is about; the rest under `other`. */
export function strategyFindings(findings: Finding[]): { by: Partial<Record<Field, Finding[]>>; other: Finding[] } {
	const by: Partial<Record<Field, Finding[]>> = {};
	const other: Finding[] = [];
	for (const finding of findings) {
		if (finding.area !== 'strategy' || finding.accepted) continue;
		// The empty sections are shown by the form itself; an unsure reading by the card at the top.
		if (finding.rule === 'strategy-missing' || finding.id === 'captured-unsure:strategy') continue;
		const [rule, what = ''] = finding.id.split(':');
		const fields =
			rule === 'competitors-colors'
				? (['competitors'] as Field[])
				: rule === 'strategy-thin' && isField(what)
					? [what]
					: rule === 'strategy-same'
						? what.split('-').filter(isField)
						: [];
		if (!fields.length) other.push(finding);
		for (const field of fields) (by[field] ??= []).push(finding);
	}
	return { by, other };
}

/** The open findings about the values, by the value they name (`values-generic:<slug>`), and the rest. */
export function valueFindings(findings: Finding[]): { byValue: Map<string, Finding>; other: Finding[] } {
	const byValue = new Map<string, Finding>();
	const other: Finding[] = [];
	for (const finding of findings) {
		if (finding.area !== 'values' || finding.accepted) continue;
		if (finding.id === 'captured-unsure:values' || finding.id === 'step-open:values') continue;
		const named = finding.title.match(/^"([^"]+)"/);
		if (finding.rule === 'values-generic' && named) byValue.set(named[1].toLowerCase(), finding);
		else other.push(finding);
	}
	return { byValue, other };
}

// ---------------------------------------------------------------- edits that survive a refresh

/**
 * An edit in progress. `base` is what the server had when the person started, `value` what they
 * have typed; `theirs` is set when the server changed meanwhile (an agent, another tab) to
 * something else than either.
 */
export type Held<T> = { base: T; value: T; theirs?: T };

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * Brings an edit up to date with what the server has now. Untouched, it follows the server; once
 * the person typed, their text stays, and a different server value is offered beside it instead
 * of replacing it.
 */
export function follow<T>(held: Held<T> | undefined, server: T, same: (a: T, b: T) => boolean): Held<T> {
	// Nothing changed: the same object, so rows keep their identity (and an input its focus).
	if (held && held.theirs === undefined && same(held.base, server) && same(held.value, server)) return held;
	if (!held || same(held.value, held.base) || same(held.value, server)) return { base: clone(server), value: clone(server) };
	if (same(held.base, server)) return held.theirs === undefined ? held : { base: held.base, value: held.value };
	if (held.theirs !== undefined && same(held.theirs, server)) return held;
	return { base: held.base, value: held.value, theirs: clone(server) };
}

/** Takes the server's version and drops the person's edit. */
export const takeTheirs = <T>(held: Held<T>): Held<T> =>
	held.theirs === undefined ? held : { base: clone(held.theirs), value: clone(held.theirs) };

/** Keeps the person's edit, now measured against the server's newer version. */
export const keepMine = <T>(held: Held<T>): Held<T> =>
	held.theirs === undefined ? held : { base: clone(held.theirs), value: held.value };

export const sameText = (a: string, b: string) => a.trim() === b.trim();

/** Competitor rows as the server would keep them, plus rows that are not empty but lack a name, so those still count as an edit. */
const competitorKey = (rows: Competitor[]) =>
	JSON.stringify(
		rows
			.map((row) => ({ name: row.name.trim(), colors: row.colors.trim(), note: row.note.trim() }))
			.filter((row) => row.name || row.colors || row.note)
	);
export const sameCompetitors = (a: Competitor[], b: Competitor[]) => competitorKey(a) === competitorKey(b);

const wordsKey = (words: string[]) => JSON.stringify(words.map((word) => word.trim()).filter(Boolean));
export const sameWords = (a: string[], b: string[]) => wordsKey(a) === wordsKey(b);

/** The words of a personality typed in one go: "warm, direct; curious". */
export function splitWords(text: string): string[] {
	return text
		.split(/[,;·\n]+/)
		.map((word) => word.trim())
		.filter(Boolean);
}

/** Adds words to a list, leaving out the ones it has already (in any case). */
export function addWords(list: string[], words: string[]): string[] {
	const out = [...list];
	for (const word of words) if (!out.some((entry) => entry.toLowerCase() === word.toLowerCase())) out.push(word);
	return out;
}

// ---------------------------------------------------------------- sending a section

/** Why a section cannot be sent as it is, or nothing. `set_strategy` skips empty answers, so a section cannot be emptied. */
export function sectionProblem(field: Field, value: string | Competitor[] | string[]): string | undefined {
	if (field === 'competitors') {
		const rows = (value as Competitor[]).filter((row) => row.name.trim() || row.colors.trim() || row.note.trim());
		if (!rows.length) return 'Add at least one competitor or alternative.';
		const nameless = rows.filter((row) => !row.name.trim()).length;
		if (nameless) return nameless === 1 ? 'One row has no name.' : `${nameless} rows have no name.`;
		const names = rows.map((row) => row.name.trim().toLowerCase());
		const twice = names.find((name, i) => names.indexOf(name) !== i);
		if (twice) return `"${rows.find((row) => row.name.trim().toLowerCase() === twice)?.name.trim()}" is listed twice.`;
		return undefined;
	}
	if (field === 'personality') return (value as string[]).some((word) => word.trim()) ? undefined : 'Add at least one word.';
	if (!(value as string).trim()) return 'Write an answer first. A section cannot be emptied, only answered anew.';
	const words = wordCount(value as string);
	if (words > MAX_SECTION_WORDS)
		return `That is ${words} words. A section is the answer in one or two sentences, at most ${MAX_SECTION_WORDS} words: keep the point, and add the long text as a source in Collect.`;
	return undefined;
}

/** Past this many words a text section stops reading as an answer: the kit's story and every later reason quote it whole. */
export const LONG_SECTION_WORDS = 60;
/** More than this is a pasted document, not an answer, and is not saved. */
export const MAX_SECTION_WORDS = 250;

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** A word on a text section that is getting long, or nothing. It saves up to `MAX_SECTION_WORDS`. */
export function lengthNote(text: string): string | undefined {
	const words = wordCount(text);
	if (words <= LONG_SECTION_WORDS) return undefined;
	if (words > MAX_SECTION_WORDS) return `${words} words: too long to save. Keep the answer to one or two sentences, at most ${MAX_SECTION_WORDS} words.`;
	return `${words} words, long for a section: one or two sentences read best on the kit and in every step that quotes it.`;
}

/** What `set_strategy` is sent for one section: just that section, tidied. */
export function sectionInput(field: Field, value: string | Competitor[] | string[]): Partial<Strategy> {
	if (field === 'competitors')
		return {
			competitors: (value as Competitor[])
				.map((row) => ({ name: row.name.trim(), colors: row.colors.trim(), note: row.note.trim() }))
				.filter((row) => row.name)
		};
	if (field === 'personality') return { personality: (value as string[]).map((word) => word.trim()).filter(Boolean) };
	return { [field]: (value as string).trim() };
}

/** A colour from outside, only if it really is a hex colour: it goes into an inline style. */
export function safeHex(hex: string | undefined): string | undefined {
	const value = hex?.trim().toLowerCase();
	return value && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(value) ? value : undefined;
}

/** The hex colours written in a competitor's colours ("deep green #00704A on white"), to show as swatches. */
export function hexesIn(text: string): string[] {
	return [...new Set((text.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) ?? []).map((hex) => safeHex(hex)).filter((hex): hex is string => !!hex))];
}

/** How far the strategy is: answered sections, and the ones still open. */
export function strategyProgress(strategy: Partial<Strategy>): { answered: number; open: Field[] } {
	const open = STRATEGY_FIELDS.filter((field) => !strategy[field]?.length);
	return { answered: STRATEGY_FIELDS.length - open.length, open };
}

// ---------------------------------------------------------------- values

/** A value as the table edits it: the keywords as one line of text, and whether it is picked. */
export type Row = { id: string; value: string; meaning: string; keywords: string; picked: boolean; own: boolean };

let rows = 0;
const rowId = () => `row-${++rows}`;

export const joinKeywords = (keywords: string[]) => keywords.join(', ');

/** The keywords of a row, tidied: split at commas, without doubles. */
export function keywordsOf(text: string): string[] {
	return addWords([], splitWords(text));
}

export const toRow = (value: Value, picked: boolean, own = false): Row => ({
	id: rowId(),
	value: value.value,
	meaning: value.meaning,
	keywords: joinKeywords(value.keywords),
	picked,
	own
});

export const emptyRow = (): Row => ({ id: rowId(), value: '', meaning: '', keywords: '', picked: true, own: true });

export const toValue = (row: Row): Value => ({ value: row.value.trim(), meaning: row.meaning.trim(), keywords: keywordsOf(row.keywords) });

/**
 * The table to start from. While values are being changed: the decided ones (picked), then any
 * candidates that are not among them. Otherwise the candidates, none picked.
 */
export function startRows(draft: Draft, changing: boolean): Row[] {
	const decided = changing ? (draft.chosen.values ?? []) : [];
	const names = new Set(decided.map((value) => value.value.trim().toLowerCase()));
	return [
		...decided.map((value) => toRow(value, true)),
		...draft.candidates.filter((value) => !names.has(value.value.trim().toLowerCase())).map((value) => toRow(value, false))
	];
}

const rowsKey = (list: Row[]) =>
	JSON.stringify(
		list
			.map((row) => ({ ...toValue(row), picked: row.picked }))
			.filter((row) => row.value || row.meaning || row.keywords.length)
	);
export const sameRows = (a: Row[], b: Row[]) => rowsKey(a) === rowsKey(b);

/** What is still missing for one value to count as complete. */
export function rowProblems(row: Row): string[] {
	const problems: string[] = [];
	const value = toValue(row);
	if (!value.value) problems.push('a name');
	if (!value.meaning) problems.push('a meaning');
	const n = value.keywords.length;
	if (n < 3) problems.push(n ? `${3 - n} more keyword${3 - n === 1 ? '' : 's'} (three to five)` : 'three to five keywords');
	if (n > 5) problems.push(`${n - 5} keyword${n - 5 === 1 ? '' : 's'} fewer (three to five)`);
	return problems;
}

export type PickCheck = { ready: boolean; picked: Value[]; why: string; incomplete: string[]; twice: string[] };

/** Whether the picked rows can be approved as they are: five or six, each complete, no name twice. */
export function checkPick(list: Row[]): PickCheck {
	const chosen = list.filter((row) => row.picked);
	const picked = chosen.map(toValue);
	const incomplete = chosen.filter((row) => rowProblems(row).length).map((row) => row.id);
	const names = picked.map((value) => value.value.toLowerCase());
	const twice = chosen.filter((_, i) => names[i] && names.indexOf(names[i]) !== i).map((row) => row.id);
	let why = '';
	if (chosen.length < 5) why = `Pick ${plural(5 - chosen.length, 'more value')}: a brand keeps five or six.`;
	else if (chosen.length > 6) why = `Leave out ${plural(chosen.length - 6, 'value')}: a brand keeps five or six.`;
	else if (incomplete.length)
		why = `${incomplete.length === 1 ? 'One picked value is' : `${incomplete.length} picked values are`} not complete yet: each needs a name, a meaning and three to five keywords.`;
	else if (twice.length) why = `"${picked[chosen.findIndex((row) => row.id === twice[0])].value}" is picked twice.`;
	return { ready: !why, picked, why, incomplete, twice };
}

/** The decisions after the values that changing them puts in question. */
export function laterDecided(draft: Draft): Step[] {
	return STEPS.slice(1).filter((step) => draft.chosen[step] !== undefined);
}

/** Why values cannot be recorded yet on this brand, or nothing. Mirrors the order check of `set_values`. */
export function valuesBlocked(draft: Draft): string | undefined {
	if (draft.path === 'existing') return undefined;
	const { open } = strategyProgress(draft.strategy);
	if (!open.length) return undefined;
	return `The strategy comes first: ${open.map((field) => SECTIONS[field].title.toLowerCase()).join(', ')} ${open.length === 1 ? 'is' : 'are'} still open.`;
}
