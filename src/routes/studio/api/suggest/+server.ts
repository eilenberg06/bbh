import { json } from '@sveltejs/kit';
import { STEPS, type Imagery, type OptionStep, type Voice } from '#lib/brand.ts';
import { gather } from '#lib/server/adopt/index.ts';
import { callAs, person } from '#lib/server/studio/who.ts';
import { loadDraft, updateDraft } from '#lib/server/draft.ts';
import { imageModelAvailable } from '#lib/server/pictures/gemini.ts';
import { studioState } from '#lib/server/studio/state.ts';
import {
	SUGGESTIBLE,
	markOwn,
	backgroundOf,
	foreign,
	plain,
	wordless,
	colorHints,
	suggestColors,
	suggestFonts,
	suggestMotion,
	suggestRoundness,
	suggestSurface,
	written,
	type Suggestible,
	type Suggestion
} from '#lib/server/studio/suggest.ts';
import type { RequestHandler } from './$types';

/**
 * "Suggest three" for the studio's step panels, without a model. A suggestion changes nothing: it
 * answers with the tool calls to make (`propose_*`), which the panel then makes through
 * `/studio/api/act` like any other tool call. What the person wrote by hand is recorded here, in
 * one go: proposed, picked and marked as theirs, which no tool can say on its own.
 *
 * - `POST { step }` for fonts, roundness, surface and motion; `{ step: 'colors', anchor: '#hex' }`
 *   for colours. Answers `{ calls, note }` (`Suggestion`).
 * - `POST { step: 'voice' | 'imagery', written: {...}, title? }` for what the person wrote. Answers
 *   `{ calls: [], note, state }` once it is the decision.
 * - `GET ?step=colors` answers the colours to start from (`ColorHints`); `GET ?step=imagery`
 *   whether this server can generate pictures at all (`{ pictures: boolean }`), which the state
 *   does not say.
 *
 * A refusal is `{ message }` with status 400 (or 404 without a brand), in words for the person.
 */

const refuse = (message: string, status = 400) => json({ message }, { status });

const OPTION_STEPS = STEPS.filter((step): step is OptionStep => step !== 'values');

export const GET: RequestHandler = async ({ url }) => {
	const draft = await loadDraft();
	if (!draft) return refuse('No brand has been started yet.', 404);
	const asked = url.searchParams.get('step');
	if (asked === 'imagery') return json({ pictures: imageModelAvailable() }, { headers: { 'cache-control': 'no-store' } });
	if (asked !== 'colors') return refuse('Only the colour and imagery steps have hints: ask with ?step=colors or ?step=imagery.');
	const evidence = await gather(draft);
	return json(colorHints(draft, evidence.sources, evidence.captured), { headers: { 'cache-control': 'no-store' } });
};

const isText = (value: unknown): value is string => typeof value === 'string';

export const POST: RequestHandler = async ({ request, url }) => {
	const body = (await request.json().catch(() => null)) as { step?: unknown; anchor?: unknown; written?: unknown; title?: unknown } | null;
	const step = body?.step;
	if (!isText(step) || !(OPTION_STEPS as readonly string[]).includes(step))
		return refuse(`Say which step: one of ${OPTION_STEPS.join(', ')}.`);
	const draft = await loadDraft();
	if (!draft) return refuse('No brand has been started yet. Start one first.', 404);

	try {
		if (step === 'voice' || step === 'imagery') {
			if (!body?.written || typeof body.written !== 'object')
				return refuse(`A ${step === 'voice' ? 'voice' : 'imagery style'} is written, not picked from a set: ask the agent for three, or write one yourself.`);
			const own = written(step, pick(step, body.written as Record<string, unknown>), isText(body.title) ? body.title : undefined);
			for (const call of own.calls) {
				// What the person wrote, taken by their own click.
				const result = await callAs(call.tool, call.input, url.origin, person());
				if (result.isError) return refuse(result.text);
			}
			await updateDraft((draft) => markOwn(draft, step));
			return json({ calls: [], note: own.note, state: await studioState() });
		}
		const evidence = await gather(draft);
		// A brand in another language: chosen by the options' own characters, told in neutral facts.
		const other = foreign(draft);
		const words = other ? wordless(draft) : draft;
		let suggestion: Suggestion;
		switch (step as Suggestible) {
			case 'fonts': {
				const families = [
					...(evidence.captured?.brand.typography.families ?? []).map((entry) => entry.value.family),
					...evidence.extracts.flatMap(({ extract }) => (extract.fonts ?? []).map((font) => font.family))
				];
				suggestion = suggestFonts(words, families);
				break;
			}
			case 'colors':
				if (!isText(body?.anchor) || !body.anchor.trim()) return refuse('Pick a brand colour first; the three palettes are built around it.');
				suggestion = suggestColors(words, body.anchor, backgroundOf(evidence.captured));
				break;
			case 'roundness':
				suggestion = suggestRoundness(words);
				break;
			case 'surface':
				suggestion = suggestSurface(words);
				break;
			case 'motion':
				suggestion = suggestMotion(words);
				break;
			default:
				return refuse(`${step} cannot be suggested here. Steps that can: ${SUGGESTIBLE.join(', ')}.`);
		}
		return json(other ? plain(suggestion) : suggestion);
	} catch (e) {
		return refuse(e instanceof Error ? e.message : String(e));
	}
};

/** Only the fields the propose tool takes, so nothing else rides along into the brand. The tool checks the rest. */
function pick(step: 'voice' | 'imagery', given: Record<string, unknown>): Voice | Imagery {
	const text = (value: unknown) => (isText(value) ? value : '');
	if (step === 'imagery')
		return { summary: text(given.summary), attributes: Array.isArray(given.attributes) ? given.attributes.map(text) : [] };
	const samples = (given.samples ?? {}) as Record<string, unknown>;
	return {
		traits: Array.isArray(given.traits)
			? given.traits.map((entry) => ({ trait: text((entry as Record<string, unknown>)?.trait), description: text((entry as Record<string, unknown>)?.description) }))
			: [],
		samples: { headline: text(samples.headline), body: text(samples.body), button: text(samples.button) }
	};
}
