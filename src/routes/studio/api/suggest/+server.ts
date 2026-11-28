import { json } from '@sveltejs/kit';
import { STEPS, type Imagery, type OptionStep, type Voice } from '#lib/brand.ts';
import { gather } from '#lib/server/adopt/index.ts';
import { loadDraft } from '#lib/server/draft.ts';
import {
	SUGGESTIBLE,
	backgroundOf,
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
 * "Suggest three" for the studio's step panels, without a model. It changes nothing: it answers
 * with the tool calls to make (`propose_*`, and `choose` for something written by hand), which
 * the panel then makes through `/studio/api/act` like any other tool call.
 *
 * - `POST { step }` for fonts, roundness, surface and motion; `{ step: 'colors', anchor: '#hex' }`
 *   for colours; `{ step: 'voice' | 'imagery', written: {...}, title? }` for what the person wrote.
 *   Answers `{ calls, note }` (`Suggestion`).
 * - `GET ?step=colors` answers the colours to start from (`ColorHints`).
 *
 * A refusal is `{ message }` with status 400 (or 404 without a brand), in words for the person.
 */

const refuse = (message: string, status = 400) => json({ message }, { status });

const OPTION_STEPS = STEPS.filter((step): step is OptionStep => step !== 'values');

export const GET: RequestHandler = async ({ url }) => {
	const draft = await loadDraft();
	if (!draft) return refuse('No brand has been started yet.', 404);
	if (url.searchParams.get('step') !== 'colors') return refuse('Only the colour step has hints: ask with ?step=colors.');
	const evidence = await gather(draft);
	return json(colorHints(draft, evidence.sources, evidence.captured), { headers: { 'cache-control': 'no-store' } });
};

const isText = (value: unknown): value is string => typeof value === 'string';

export const POST: RequestHandler = async ({ request }) => {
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
			return json(written(step, pick(step, body.written as Record<string, unknown>), isText(body.title) ? body.title : undefined));
		}
		const evidence = await gather(draft);
		let suggestion: Suggestion;
		switch (step as Suggestible) {
			case 'fonts': {
				const families = [
					...(evidence.captured?.brand.typography.families ?? []).map((entry) => entry.value.family),
					...evidence.extracts.flatMap(({ extract }) => (extract.fonts ?? []).map((font) => font.family))
				];
				suggestion = suggestFonts(draft, families);
				break;
			}
			case 'colors':
				if (!isText(body?.anchor) || !body.anchor.trim()) return refuse('Pick a brand colour first; the three palettes are built around it.');
				suggestion = suggestColors(draft, body.anchor, backgroundOf(evidence.captured));
				break;
			case 'roundness':
				suggestion = suggestRoundness(draft);
				break;
			case 'surface':
				suggestion = suggestSurface(draft);
				break;
			case 'motion':
				suggestion = suggestMotion(draft);
				break;
			default:
				return refuse(`${step} cannot be suggested here. Steps that can: ${SUGGESTIBLE.join(', ')}.`);
		}
		return json(suggestion);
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
