import { at } from '#lib/at.ts';
import type { Studio } from '#lib/studio/client.svelte.ts';

/**
 * The panel's one request of its own: `/studio/api/suggest` works out which three options to
 * propose and answers with the tool calls; those are then made through `studio.act`, like any
 * click, so the state, the errors and the notices are the studio's as usual.
 */

/** Shapes of `src/lib/server/studio/suggest.ts`, repeated here because that file is server only. */
type Suggestion = { calls: { tool: string; input: Record<string, unknown> }[]; note: string };
export type ColorHints = { anchors: { hex: string; where: string }[]; competitors: { name: string; colors: string[] }[]; current?: string };

async function ask<T>(init?: RequestInit, query = ''): Promise<T> {
	let response: Response;
	try {
		response = await fetch(at(`/studio/api/suggest${query}`), init);
	} catch {
		throw new Error('The studio could not reach its server. Check the connection and try again.');
	}
	const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
	if (!response.ok || !body) throw new Error(body?.message ?? `The suggestion failed (${response.status}).`);
	return body;
}

/**
 * Asks for a suggestion and makes its calls in order. Returns the suggestion's note once every
 * call went through, or `undefined` if something refused (the studio's `error` then says what).
 */
export async function suggest(studio: Studio, body: Record<string, unknown>): Promise<string | undefined> {
	let suggestion: Suggestion;
	try {
		suggestion = await ask<Suggestion>({
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
	} catch (e) {
		studio.error = e instanceof Error ? e.message : String(e);
		return undefined;
	}
	for (const call of suggestion.calls) {
		const result = await studio.act(call.tool, call.input);
		if (!result || result.isError) return undefined;
	}
	studio.notice = suggestion.note;
	return suggestion.note;
}

/** The colours the colour step can start from. Empty lists if they cannot be fetched: the picker works without them. */
export async function colorHints(): Promise<ColorHints> {
	try {
		return await ask<ColorHints>(undefined, '?step=colors');
	} catch {
		return { anchors: [], competitors: [] };
	}
}
