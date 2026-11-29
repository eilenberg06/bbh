import { at } from '#lib/at.ts';
import type { Competitor } from '#lib/brand.ts';
import { personError } from '#lib/components/studio/shell/frame.ts';
import type { StudioState } from '#lib/studio.ts';
import { within, type Studio } from '#lib/studio/client.svelte.ts';
import type { Field } from './foundation.ts';

/**
 * "Write three for me": the one request of the Strategy and Values panels that is not a tool call.
 * `/studio/api/suggest/words` has the model draft a strategy section three ways (nothing is stored;
 * the person's pick is saved with `set_strategy` like anything typed), or write the candidate
 * values, which the server puts on the table itself and answers with the state after it.
 */

/** Shapes of `src/lib/server/studio/write-three.ts`, repeated here because that file is server only. */
export type TextDraft = { angle: string; text: string };
export type CompetitorsDraft = { angle: string; rows: Competitor[] };
export type PersonalityDraft = { angle: string; words: string[] };
/** What came back for one section: usually three drafts, sometimes two. */
export type Drafts =
	| { kind: 'text'; options: TextDraft[] }
	| { kind: 'competitors'; options: CompetitorsDraft[] }
	| { kind: 'personality'; options: PersonalityDraft[] };
export type AnyDraft = TextDraft | CompetitorsDraft | PersonalityDraft;

export type WriteOptions = {
	/** Drafts already shown, each as one line of plain text (`avoidLine`), so the next three are others. */
	avoid?: string[];
	/** The id of an open review finding on the section, which the drafts should settle. */
	finding?: string;
	/** Write afresh instead of answering what was written in the last ten minutes. */
	again?: boolean;
	/** What the person typed under the drafts: what to change, or another draft described. */
	note?: string;
};

/** What `studio.busy` holds while drafts are written, and while candidates are (the tool the server runs for them). */
export const WRITING = 'write_three';
const WRITING_VALUES = 'propose_values';

/** A model call of at most a minute on the server, and some room for the way there and back. */
const LIMIT_MS = 120_000;

/** Runs a request while `studio.busy` names it, so the frame's bar says what is running and for how long. */
async function during<T>(studio: Studio, what: string, work: () => Promise<T>): Promise<T> {
	studio.busy = [...studio.busy, what];
	try {
		return await work();
	} finally {
		const index = studio.busy.indexOf(what);
		studio.busy = studio.busy.filter((_, i) => i !== index);
	}
}

async function ask<T>(body: Record<string, unknown>): Promise<T> {
	let response: Response;
	let answer: (T & { message?: string }) | null;
	try {
		({ response, answer } = await within(async (signal) => {
			const response = await fetch(at('/studio/api/suggest/words'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body),
				signal
			});
			return { response, answer: (await response.json().catch(() => null)) as (T & { message?: string }) | null };
		}, LIMIT_MS));
	} catch (e) {
		// `within` gave up with its own sentence; anything else is the connection.
		if (e instanceof Error && !(e instanceof TypeError) && e.name !== 'AbortError') throw e;
		throw new Error('The studio could not reach its server. Check the connection and try again.');
	}
	if (!response.ok || !answer) {
		const message = answer?.message?.trim();
		// The server's refusals are sentences for the person; one passed on from a tool may name it.
		throw new Error(message ? (/\b[a-z]+_[a-z_]+\b/.test(message) ? personError(message) : message) : `Nothing could be written (${response.status}).`);
	}
	return answer;
}

/**
 * Asks the model for three drafts of one strategy section. Returns what arrived (three, sometimes
 * two); throws an `Error` whose message is one sentence for the person when the server refuses,
 * the model fails or nothing usable comes back. Nothing is stored and `studio.error` is left
 * alone: the card that asked shows the sentence.
 */
export async function writeThree(studio: Studio, section: Field, options: WriteOptions = {}): Promise<Drafts> {
	const answer = await during(studio, WRITING, () =>
		ask<{ kind?: string; options?: unknown }>({
			section,
			...(options.again ? { again: true } : {}),
			...(options.avoid?.length ? { avoid: options.avoid } : {}),
			...(options.finding ? { finding: options.finding } : {}),
			...(options.note?.trim() ? { note: options.note.trim() } : {})
		})
	);
	const kind = answer.kind;
	if ((kind !== 'text' && kind !== 'competitors' && kind !== 'personality') || !Array.isArray(answer.options) || !answer.options.length)
		throw new Error('Nothing usable came back. Try again.');
	return { kind, options: answer.options } as Drafts;
}

/**
 * Has the model write eight to ten candidate values from the strategy; the server puts them on the
 * table and the new state goes into the studio, as after any act. Throws like `writeThree`.
 */
export async function writeValues(studio: Studio, options: { again?: boolean } = {}): Promise<void> {
	const answer = await during(studio, WRITING_VALUES, () =>
		ask<{ state?: StudioState }>({ section: 'values', ...(options.again ? { again: true } : {}) })
	);
	if (answer.state) studio.state = answer.state;
	else await studio.refresh();
}

/** A draft as the value its section's card holds: the text, the competitor rows, or the words. */
export function draftValue(draft: AnyDraft): string | Competitor[] | string[] {
	if ('text' in draft) return draft.text;
	if ('rows' in draft) return draft.rows.map((row) => ({ name: row.name, colors: row.colors, note: row.note }));
	return [...draft.words];
}

/** A draft as one line of plain text, for the `avoid` list of "Write three others". */
export function avoidLine(draft: AnyDraft): string {
	const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
	if ('text' in draft) return flat(draft.text);
	if ('rows' in draft)
		return draft.rows
			.map((row) => flat(row.name))
			.filter(Boolean)
			.join(', ');
	return draft.words.map(flat).filter(Boolean).join(', ');
}

/** The lines of every draft shown so far, without doubles and without empty ones. */
export function avoidLines(seen: string[], drafts: Drafts | null): string[] {
	const out = [...seen];
	for (const draft of drafts?.options ?? []) {
		const line = avoidLine(draft);
		if (line && !out.includes(line)) out.push(line);
	}
	return out;
}
