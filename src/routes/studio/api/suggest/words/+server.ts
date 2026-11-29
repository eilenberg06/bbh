import { createHash } from 'node:crypto';
import { json } from '@sveltejs/kit';
import { gather } from '#lib/server/adopt/index.ts';
import { audit } from '#lib/server/audit/index.ts';
import { perBrand } from '#lib/server/brands/context.ts';
import { assertReady, loadDraft } from '#lib/server/draft.ts';
import { NO_MODEL, describeError, llmAvailable } from '#lib/server/llm/index.ts';
import { studioState } from '#lib/server/studio/state.ts';
import { callAs, person } from '#lib/server/studio/who.ts';
import { MAX_NOTE, WRITE_SECTIONS, writeThree, type WriteSection, type Written } from '#lib/server/studio/write-three.ts';
import type { RequestHandler } from './$types';

/**
 * "Write three for me": the model drafts a strategy section three ways, or writes the candidate
 * values, for the person who clicked. It is an endpoint of the studio and not a tool, so only a
 * member's click spends model credit and nothing new appears on MCP.
 *
 * `POST { section, again?, avoid?, finding? }`:
 * - `section`: one of the seven strategy sections, or `values`.
 * - `again: true`: write afresh instead of answering what was written in the last ten minutes.
 * - `avoid`: drafts already shown (as plain text), so "three others" are others.
 * - `finding`: the id of an open review finding on the section, which the drafts should settle.
 * - `note`: what the person typed under the drafts ("none of these": what to change, or a draft
 *   they describe). The next three follow it; it is fenced as data like the material, and a
 *   request with a note is always written afresh.
 *
 * A strategy section answers `{ section, kind, options }` and stores nothing: the page saves the
 * person's pick with `set_strategy`. `values` puts the candidates on the table with
 * `propose_values`, as the person, and answers `{ state }`.
 *
 * A refusal is `{ message }` in words for the person: 400 for a wrong request, 404 without a
 * brand, 409 while three are being written for this brand, 502 when the model failed, 503 when
 * the server has no model.
 */

const refuse = (message: string, status = 400) => json({ message }, { status });
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** Long enough to cover a reload or a second click, short enough that new material soon counts. */
const MEMO_MS = 10 * 60_000;

type Kept = { at: number; written: Written };
/** One model call at a time per brand, and what it last wrote for each question. */
const work = perBrand(() => ({ busy: false, memo: new Map<string, Kept>() }));

export const POST: RequestHandler = async ({ request, url }) => {
	const body = (await request.json().catch(() => null)) as { section?: unknown; again?: unknown; avoid?: unknown; finding?: unknown; note?: unknown } | null;
	const section = body?.section as WriteSection;
	if (!WRITE_SECTIONS.includes(section)) return refuse(`Say which section: one of ${WRITE_SECTIONS.join(', ')}.`);
	if (!llmAvailable()) return refuse(sentence(NO_MODEL), 503);
	const draft = await loadDraft();
	if (!draft) return refuse('No brand has been started yet. Start one first.', 404);
	if (section === 'values') {
		try {
			assertReady(draft, 'values');
		} catch {
			// Asked before the model is, so no credit is spent on candidates that cannot be put down.
			return refuse('The values are written from the strategy. Fill in its open sections first.');
		}
	}
	const avoid = Array.isArray(body?.avoid) ? body.avoid.filter((entry): entry is string => typeof entry === 'string') : [];
	const findingId = typeof body?.finding === 'string' ? body.finding : undefined;
	const note = typeof body?.note === 'string' ? body.note.trim().slice(0, MAX_NOTE) : '';

	const evidence = await gather(draft);
	// The finding is looked up here, never taken from the request, so only the review's own words reach the model.
	const found = findingId ? (await audit(draft)).find((finding) => finding.id === findingId) : undefined;
	const finding = found && { title: found.title, detail: found.detail };

	const state = work();
	const now = Date.now();
	for (const [key, kept] of state.memo) if (now - kept.at > MEMO_MS) state.memo.delete(key);
	const key = createHash('sha1')
		.update(JSON.stringify([section, draft.name, draft.idea, draft.language, draft.strategy, evidence.sources.map((source) => source.id), findingId]))
		.digest('hex');

	let written = body?.again === true || avoid.length || note ? undefined : state.memo.get(key)?.written;
	if (!written) {
		if (state.busy) return refuse('Three are already being written.', 409);
		state.busy = true;
		try {
			written = await writeThree(draft, evidence, section, { finding, avoid, ...(note ? { note } : {}) });
			// What a note asked for answers that note only, not the plain question next time.
			if (!note) state.memo.set(key, { at: Date.now(), written });
		} catch (e) {
			return refuse(sentence(describeError(e)), 502);
		} finally {
			state.busy = false;
		}
	}

	const headers = { 'cache-control': 'no-store' };
	if (written.kind !== 'values') return json({ section, kind: written.kind, options: written.options }, { headers });
	// The person asked for candidates by their own click; they replace the ones on the table.
	const result = await callAs('propose_values', { candidates: written.candidates }, url.origin, person());
	if (result.isError) return refuse(result.text);
	return json({ state: await studioState() }, { headers });
};
