import {
	STEPS,
	missingStrategy,
	nextStep,
	type Draft,
	type Label,
	type Option,
	type OptionStep,
	type Step,
	type Value
} from '#lib/brand.ts';
import { EventEmitter } from 'node:events';
import { readJson, remove, writeJson } from './store.ts';

/**
 * The one brand being worked on. Every tool reads it, changes it and writes it back; there is one
 * for the whole server, shared by everyone connected.
 */

const KEY = 'draft.json';

/** Told after every change of the brand, so an open page can show it without being asked to. */
// Kept on `globalThis`: in dev a module is loaded again when it is edited, and the pages that are
// already listening must go on hearing the changes.
const shared = globalThis as { __bbhChanges?: EventEmitter };
const changes = (shared.__bbhChanges ??= new EventEmitter().setMaxListeners(200));

/** Calls `listener` after each change of the brand. Returns the function that stops it. */
export function onDraftChange(listener: () => void): () => void {
	changes.on('change', listener);
	return () => changes.off('change', listener);
}

/** Says that something a brand page shows has changed (the brand, a source, a logo). */
export const announceChange = () => void changes.emit('change');

export const loadDraft = () => readJson<Draft>(KEY);
export async function saveDraft(draft: Draft): Promise<void> {
	await writeJson(KEY, draft);
	announceChange();
}
export async function deleteDraft(): Promise<void> {
	await remove(KEY);
	announceChange();
}

let last: Promise<unknown> = Promise.resolve();

/**
 * Changes the brand: reads it, lets `change` edit it, writes it back. Changes made this way run
 * one after the other, each on what the one before it wrote, so two callers at the same moment
 * (the studio and an MCP client, two background readers) cannot lose each other's change. Use it
 * for every change that does not happen inside a single tool call; never do slow work inside
 * `change`.
 */
export function updateDraft<T>(change: (draft: Draft) => T | Promise<T>): Promise<T> {
	const run = last.then(async () => {
		const draft = await requireDraft();
		const result = await change(draft);
		await saveDraft(draft);
		return result;
	});
	last = run.catch(() => {});
	return run;
}

/** The draft, or an error that tells the caller how to begin. */
export async function requireDraft(): Promise<Draft> {
	const draft = await loadDraft();
	if (!draft) throw new Error('No brand has been started yet. Call start_brand first.');
	return draft;
}

export const newDraft = (name: string, idea: string, material: string, path: 'existing' | 'fresh' = 'fresh'): Draft => ({
	name,
	idea,
	material,
	path,
	createdAt: new Date().toISOString(),
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: []
});

/**
 * Throws unless everything before `step` is decided: the order is strategy, then the steps in
 * turn. Proposing again for a step that is already decided is fine.
 */
export function assertReady(draft: Draft, step: Step): void {
	// A brand that already exists has its look before anyone wrote its strategy down: what was read
	// from its material may be confirmed or replaced in any order. `guide` still walks the usual way.
	if (draft.path === 'existing') return;
	const missing = missingStrategy(draft);
	if (missing.length) throw new Error(`The strategy comes first. Still missing: ${missing.join(', ')}.`);
	const open = STEPS.slice(0, STEPS.indexOf(step)).find((s) => draft.chosen[s] === undefined);
	if (open) throw new Error(`${open} is not decided yet, and it comes before ${step}.`);
}

/** Throws unless these are exactly three options labelled A, B and C. */
export function assertThree(options: { label: string }[]): void {
	const labels = options.map((option) => option.label).sort().join('');
	if (labels !== 'ABC') throw new Error('Give exactly three options, labelled A, B and C.');
}

/** Decisions made after `step`, which may no longer fit once `step` changes. */
function later(draft: Draft, step: Step): Step[] {
	return STEPS.slice(STEPS.indexOf(step) + 1).filter((s) => draft.chosen[s] !== undefined);
}

/** Puts three options of a step on the table, replacing earlier ones for that step. */
export function propose<S extends OptionStep>(draft: Draft, step: S, options: Option<S>[]): void {
	(draft.options as Record<string, unknown>)[step] = options;
}

/**
 * Records the option the person picked and deletes the step's other options. If the step was
 * already decided, the decisions after it are marked for a second look.
 */
export function choose(draft: Draft, step: OptionStep, label: Label): Option {
	const options = draft.options[step] as Option[] | undefined;
	const picked = options?.find((option) => option.label === label);
	if (!picked) {
		const open = options?.map((option) => option.label).join(', ');
		throw new Error(
			open ? `Option ${label} is not on the table for ${step}. Open: ${open}.` : `Nothing is proposed for ${step} yet.`
		);
	}
	settle(draft, step);
	(draft.chosen as Record<string, unknown>)[step] = picked.value;
	draft.reasons = { ...draft.reasons, [step]: { title: picked.title, reason: picked.reason } };
	// Where the decision came from: the material if the picked option was read from it, else a proposal.
	draft.origins = { ...draft.origins };
	if (picked.origin) draft.origins[step] = picked.origin;
	else delete draft.origins[step];
	delete draft.options[step];
	return picked;
}

/** Takes a decision off the second-look list: the person looked and keeps it as it is. */
export function keep(draft: Draft, step: Step): void {
	if (draft.chosen[step] === undefined) throw new Error(`${step} is not decided yet, so there is nothing to keep.`);
	draft.stale = draft.stale.filter((s) => s !== step);
}

/** Records the approved values and clears the candidates. */
export function setValues(draft: Draft, values: Value[]): void {
	settle(draft, 'values');
	draft.chosen.values = values;
	draft.candidates = [];
}

function settle(draft: Draft, step: Step): void {
	const redo = draft.chosen[step] !== undefined;
	draft.stale = draft.stale.filter((s) => s !== step);
	if (redo) draft.stale = [...new Set([...draft.stale, ...later(draft, step)])];
}

const HOW: Record<Step, string> = {
	values:
		'the brand values. Propose eight to ten candidates with propose_values, let the person pick and adjust five or six, then record them with set_values.',
	fonts: 'the font system. Read the set with get_presets, then propose three with propose_fonts.',
	colors: 'the colours. Propose three palettes with propose_colors: one close to the category, one apart, one between.',
	roundness: 'the roundness. Propose three steps from get_presets with propose_roundness.',
	surface: 'the surface style. Propose the three styles from get_presets with propose_surface.',
	motion: 'the motion. Propose the three presets from get_presets with propose_motion.',
	voice: 'the tone of voice. Propose three voices with propose_voice, each with sample lines.',
	imagery: 'the imagery. Propose three styles with propose_imagery.'
};

/** One or two sentences on what to do next. Added to every tool reply, so no caller gets lost. */
export function guide(draft: Draft | undefined): string {
	if (!draft) return 'Next: ask about the idea and any existing material, then call start_brand.';
	const next = nextStep(draft);
	// A decided step that was opened again has options on the table although it is not the next one.
	const reopened = STEPS.filter((step) => step !== 'values' && step !== next && draft.options[step]?.length);
	const stale =
		(reopened.length ? ` Also on the table again: ${reopened.join(', ')}. Record the pick with choose.` : '') +
		(draft.stale.length
			? ` Decided before an earlier step changed, so worth a second look: ${draft.stale.join(', ')}. For each, ask the person: keep it as it is (keep) or propose again.`
			: '');
	if (next === 'strategy')
		return `Next: the strategy. Still missing: ${missingStrategy(draft).join(', ')}. Fill what the material answers, ask the person for the rest, and record it with set_strategy.${stale}`;
	if (next === 'logo')
		return `Next: the logo. Show three ideas with show_ideas, draw the one the person picks with draw_logo, and record the final one with choose_logo.${stale}`;
	if (next === 'done') return `Everything is decided. Give the person the brand page and the exports from export_brand.${stale}`;
	const open = next !== 'values' && draft.options[next]?.length;
	return open
		? `Next: ${next} is on the table. Show the options, then record the pick with choose.${stale}`
		: `Next: ${HOW[next]}${stale}`;
}
