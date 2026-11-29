import { open, type Finding } from '#lib/audit.ts';
import {
	STEPS,
	STRATEGY_FIELDS,
	missingStrategy,
	nextStep,
	type DecisionArea,
	type Draft,
	type Label,
	type Option,
	type OptionStep,
	type Step,
	type Value
} from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { EventEmitter } from 'node:events';
import { currentBrand, maybeBrand, perBrand } from './brands/context.ts';
import { DamagedFile, readJson, remove, writeJson } from './store.ts';

/**
 * The brand being worked on: the one of the request (`brands/context.ts`). Every tool reads it,
 * changes it and writes it back, in that brand's folder.
 */

const KEY = 'draft.json';

/**
 * Told after every change of a brand, so an open page can show it without being asked to. One
 * event per brand (`change:<id>`), and `any` with the brand's id for listeners that serve all.
 */
// Kept on `globalThis`: in dev a module is loaded again when it is edited, and the pages that are
// already listening must go on hearing the changes.
const shared = globalThis as { __bbhChanges?: EventEmitter };
const changes = (shared.__bbhChanges ??= new EventEmitter().setMaxListeners(0));

/**
 * Calls `listener` after each change of the brand being worked on. Outside a brand (a module that
 * registers when it is loaded) it hears every brand's changes. Returns the function that stops it.
 * A listener runs in the context of whoever made the change: it must not read the brand from there.
 */
export function onDraftChange(listener: () => void): () => void {
	const brand = maybeBrand()?.brand.id;
	if (brand === undefined) return onAnyChange(() => listener());
	const event = `change:${brand}`;
	changes.on(event, listener);
	return () => changes.off(event, listener);
}

/** Calls `listener` with the brand's id after each change of any brand. Returns the function that stops it. */
export function onAnyChange(listener: (brandId: string) => void): () => void {
	changes.on('any', listener);
	return () => changes.off('any', listener);
}

/** Says that something a brand page shows has changed (the brand, a source, a logo). */
export const announceChange = () => {
	const { id } = currentBrand().brand;
	changes.emit(`change:${id}`);
	changes.emit('any', id);
};

/**
 * The brand, or undefined before one is started. A draft.json that cannot be read is refused in
 * one sentence and never written over: everything the brand is lives in it, so it must come back
 * from a backup, and a tool that went on as if there were no brand would replace it.
 */
export async function loadDraft(): Promise<Draft | undefined> {
	try {
		return await readJson<Draft>(KEY);
	} catch (e) {
		if (!(e instanceof DamagedFile)) throw e;
		console.error(`[draft] DAMAGED: ${e.message}`);
		throw new Error("This brand's data is damaged (its draft.json cannot be read): it must be restored from a backup of the data folder by the people who run this server. Nothing was changed.");
	}
}
export async function saveDraft(draft: Draft): Promise<void> {
	await writeJson(KEY, draft);
	announceChange();
}
export async function deleteDraft(): Promise<void> {
	await remove(KEY);
	announceChange();
}

/** The end of each brand's queue of changes: brands do not wait for each other. */
const queue = perBrand(() => ({ last: Promise.resolve() as Promise<unknown> }));

/**
 * Changes the brand: reads it, lets `change` edit it, writes it back. Changes made this way run
 * one after the other, each on what the one before it wrote, so two callers at the same moment
 * (the studio and an MCP client, two background readers) cannot lose each other's change. Use it
 * for every change that does not happen inside a single tool call; never do slow work inside
 * `change`.
 */
export function updateDraft<T>(change: (draft: Draft) => T | Promise<T>): Promise<T> {
	const mine = queue();
	const run = mine.last.then(async () => {
		const draft = await requireDraft();
		const result = await change(draft);
		await saveDraft(draft);
		return result;
	});
	mine.last = run.catch(() => {});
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
	// A pick of the brand's own option keeps where it was read and is confirmed by the person now;
	// a preset or computed option carries no origin and stays the person's choice among proposals.
	if (picked.origin) draft.origins[step] = picked.origin.from === 'captured' ? { ...picked.origin, confidence: 1 } : picked.origin;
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
	// A brand that already exists was not built in this order: its colours did not come from its
	// fonts, so changing one decision puts no other in doubt (and must not reopen a signed-off kit).
	if (redo && draft.path !== 'existing') draft.stale = [...new Set([...draft.stale, ...later(draft, step)])];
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

/**
 * What the "Next:" line may know besides the brand itself. The brand alone does not say which
 * sources there are or what the audit finds; a caller that has them passes them in, and the line
 * is then exact about them. Without them it still names the tool that tells.
 */
export type Seen = { sources?: Source[]; findings?: Finding[] };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The open findings in a phrase: "8 open findings (7 blocking)". */
function openPhrase(findings: Finding[]): string {
	const blocking = open(findings, 'blocker').length;
	return `${plural(open(findings, 'nice').length, 'open finding')}${blocking ? ` (${blocking} blocking)` : ''}`;
}

/** Areas of the brand that are not decided yet, strategy sections named, in a phrase. */
function undecided(draft: Draft): string[] {
	const missing = missingStrategy(draft);
	return [
		...(missing.length ? [missing.length === STRATEGY_FIELDS.length ? 'the strategy' : `strategy (${missing.join(', ')})`] : []),
		...STEPS.filter((step) => draft.chosen[step] === undefined),
		...(draft.chosen.logo === undefined ? ['logo'] : [])
	];
}

/** Options on the table, by step; values count when candidates wait. */
const onTable = (draft: Draft): Step[] =>
	STEPS.filter((step) => (step === 'values' ? draft.candidates.length > 0 : (draft.options[step]?.length ?? 0) > 0));

const STALE = (draft: Draft) =>
	draft.stale.length
		? ` Decided before an earlier step changed, so worth a second look: ${draft.stale.join(', ')}. For each, ask the person: keep it as it is (keep) or propose again.`
		: '';

/** Before any brand exists: which way in, or, with material collected, adopting it. */
function beforeBrand(sources: Source[] | undefined): string {
	if (sources?.length) {
		const reading = sources.filter((source) => source.status === 'queued' || source.status === 'reading');
		if (reading.length)
			return `Next: ${plural(sources.length, 'source')} collected, ${reading.length} still being read; list_sources shows how far. Once they are read and the person has brought everything, adopt_brand starts the brand from them.`;
		return `Next: ${plural(sources.length, 'source')} collected and no brand started yet. Show the person what was read (list_sources, get_source) and ask whether anything is missing; then adopt_brand starts the brand from them.`;
	}
	const known = sources ? '' : ' list_sources shows whether material was already collected.';
	return `Next: ask the person whether the brand already exists (a website, guidelines, a logo, documents) or is a fresh idea, and read whatever they share before asking more. Existing: add each piece with add_source, then adopt_brand. Fresh idea: ask about the idea, then start_brand.${known}`;
}

/**
 * A brand built from its own material. Its order is not enforced: the review is the way through,
 * so the line points at what is on the table, at the findings, and at what is still undecided.
 */
function existingGuide(draft: Draft, findings: Finding[] | undefined): string {
	const parts: string[] = [];
	// Fresh from adoption the person has seen nothing yet: what was read comes before any decision.
	// The brand cannot tell who picked a captured option, so anything else counts as the person at work:
	// an accepted finding, a decision or a strategy not read from the material, an option proposed here.
	const captured = (area: DecisionArea) => draft.origins?.[area]?.from === 'captured';
	const untouched =
		!draft.accepted?.length &&
		STEPS.every((step) => draft.chosen[step] === undefined || captured(step)) &&
		(draft.chosen.logo === undefined || captured('logo')) &&
		(missingStrategy(draft).length === STRATEGY_FIELDS.length || captured('strategy')) &&
		!STEPS.some((step) => step !== 'values' && draft.options[step]?.some((option) => !option.origin));
	if (untouched)
		parts.push(
			'Show the person what was read from their material and where it was seen (get_brand gives each decision with its source and how sure the reading is), and ask whether anything is wrong before anything else is decided.'
		);
	// Readings the audit calls uncertain stay open until the person has said they are right; naming
	// them with their ids gives the caller something it can finish instead of a reminder it can skip.
	const unsure = findings ? open(findings, 'nice').filter((finding) => finding.rule === 'captured-unsure') : [];
	if (unsure.length)
		parts.push(
			`Read but not certain, so not confirmed until the person says so: ${unsure.map((finding) => `${finding.area} (${finding.id})`).join(', ')}. Show each with what was read and where, ask whether it is right, and accept_finding with its id only once they say it is.`
		);
	const table = onTable(draft);
	const read = table.filter((step) => step !== 'values' && draft.options[step]?.some((option) => option.origin));
	if (table.length)
		parts.push(
			`On the table: ${table.join(', ')}. Show the options${read.length ? ` (${read.join(', ')} with what each was read from)` : ''} and ask; record the pick with choose${table.includes('values') ? ', and the values the person approves with set_values' : ''}.`
		);
	if (findings) {
		const openNow = open(findings, 'nice');
		if (openNow.length) {
			parts.push(
				`review_brand has ${openPhrase(findings)}. Go through them with the person one at a time, in the order it gives, most serious first: lay out the ways out, take the one they pick with apply_fix, and accept_finding only when they say it stays as it is.`
			);
			// Nothing blocks any more: the rest is the person's to look at, and the sign-off is in reach.
			if (!open(findings, 'blocker').length && !undecided(draft).length && !draft.published)
				parts.push(
					'None of them blocks the sign-off, but each is the person\'s to see before it: they are not optional extras to mention in passing. Take them to the person one at a time (remarks may be gathered in one message); once each is fixed, accepted by the person, or seen and left open by their choice, and the person confirms the whole design system, publish_brand signs it off.'
				);
		} else if (draft.published) parts.push('Nothing is open in review_brand, and the brand is signed off.');
		else
			parts.push(
				'Nothing is open in review_brand: once get_gates says everything is ready for the sign-off and the person confirms the whole design system, publish_brand signs it off.'
			);
	} else
		parts.push(
			'review_brand says what is missing, unclear or wrong, gate by gate, with ways out: go through it with the person one finding at a time, take the way out they pick with apply_fix, and accept_finding only when they say it stays as it is.'
		);
	const left = undecided(draft);
	if (left.length) parts.push(`Not decided yet: ${left.join(', ')}.`);
	else if (!findings)
		parts.push(
			draft.published
				? 'Everything is decided and the brand is signed off.'
				: 'Everything is decided: once get_gates says everything is ready for the sign-off and the person confirms the whole design system, publish_brand signs it off.'
		);
	return `Next: ${parts.join(' ')}${STALE(draft)}`;
}

/** One or two sentences on what to do next. Added to every tool reply, so no caller gets lost. */
export function guide(draft: Draft | undefined, seen: Seen = {}): string {
	if (!draft) return beforeBrand(seen.sources);
	if (draft.path === 'existing') return existingGuide(draft, seen.findings);
	const next = nextStep(draft);
	// A decided step that was opened again has options on the table although it is not the next one.
	const reopened = STEPS.filter((step) => step !== 'values' && step !== next && draft.options[step]?.length);
	// Findings about what is already decided; those about the steps still ahead are the steps themselves.
	const decided = (area: Finding['area']) =>
		area === 'sources' ||
		area === 'assets' ||
		(area === 'strategy' ? missingStrategy(draft).length === 0 : area === 'logo' ? draft.chosen.logo !== undefined : draft.chosen[area] !== undefined);
	const aside = seen.findings ? open(seen.findings, 'nice').filter((finding) => decided(finding.area)) : [];
	const stale =
		(reopened.length ? ` Also on the table again: ${reopened.join(', ')}. Record the pick with choose.` : '') +
		STALE(draft) +
		(next !== 'done' && aside.length
			? ` review_brand also has ${openPhrase(aside)} about what is decided so far; take them up with the person when this step is done.`
			: '');
	if (next === 'strategy')
		return `Next: the strategy. Still missing: ${missingStrategy(draft).join(', ')}. Fill what the material answers, ask the person for the rest, and record it with set_strategy.${stale}`;
	if (next === 'logo')
		return `Next: the logo. Show three ideas with show_ideas, draw the one the person picks with draw_logo, and record the final one with choose_logo.${stale}`;
	if (next === 'done' && draft.stale.length) {
		const [first, ...rest] = draft.stale;
		return `Next: ${first} was decided before an earlier step changed. Show the person ${first} next to what changed and ask: keep it as it is (keep) or propose three again.${rest.length ? ` After it: ${rest.join(', ')}.` : ''}`;
	}
	if (next === 'done') {
		const findings = seen.findings;
		const review = !findings
			? ' Then review_brand: go through what it finds with the person, one finding at a time; once get_gates says everything is ready for the sign-off and the person confirms the whole design system, publish_brand signs it off.'
			: open(findings, 'nice').length
				? draft.published
					? ` The brand is signed off; review_brand still has ${openPhrase(findings)}, to take up with the person when they want.`
					: ` review_brand has ${openPhrase(findings)}: go through them with the person one at a time before the sign-off.`
				: draft.published
					? ' Nothing is open in review_brand, and the brand is signed off.'
					: ' Nothing is open in review_brand: once get_gates says everything is ready for the sign-off and the person confirms the whole design system, publish_brand signs it off.';
		return `Next: everything is decided. Show the person the brand page and the exports from export_brand.${review}${stale}`;
	}
	const waiting = next !== 'values' && draft.options[next]?.length;
	return waiting
		? `Next: ${next} is on the table. Show the options, then record the pick with choose.${stale}`
		: `Next: ${HOW[next]}${stale}`;
}
