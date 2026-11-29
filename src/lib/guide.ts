import { open, restatesRequirement, type Finding } from './audit.ts';
import { STEPS, STRATEGY_FIELDS, missingStrategy, nextStep, type Draft, type Option, type OptionStep, type Step } from './brand.ts';
import { GATES, missingLine, readyToSignOff } from './gates.ts';
import { decidedArea, onTable, stillReading, undecidedAreas, unsure, untouched } from './order.ts';
import { viewFor, type StudioState, type View } from './studio.ts';

/**
 * The guided route: the same work as the studio, one screen at a time. `guideStep` looks at the
 * studio's state and names the single screen to show now; the pages only draw it and act through
 * the studio's tools. The order is the one the server's "Next:" line follows (`order.ts`), so a
 * person in the guide and a model on MCP are led the same way. Pure: nothing is stored here, and
 * what the page alone knows (the way in before a brand exists, what was put off, what is running)
 * comes in as `GuideLocal`.
 */

/** A strategy section, and those of them that are a text (the other two are lists of words). */
export type StrategyField = (typeof STRATEGY_FIELDS)[number];
export type TextField = Exclude<StrategyField, 'competitors' | 'personality'>;

export type GuideStep =
	/** Before anything: does the brand exist already, or is it an idea? */
	| { kind: 'way' }
	/** One text to write: the idea a fresh brand starts from, or a strategy section. */
	| { kind: 'ask-text'; id: 'idea' | `strategy:${TextField}` }
	/** A strategy section that is a list: the competitors, the personality words. */
	| { kind: 'pick-words'; id: 'strategy:competitors' | 'strategy:personality' }
	/** The values: candidates (none yet, or some on the table) to approve five or six of. */
	| { kind: 'pick-many'; id: 'values' }
	/** An option step with nothing on the table: three options are to be asked for. */
	| { kind: 'propose'; step: OptionStep }
	/** An option step with options on the table. `decided`: the step has a decision the pick would replace. */
	| { kind: 'pick-one'; step: OptionStep; options: Option[]; decided: boolean }
	| { kind: 'add-source' }
	/** Work that runs by itself; the screen says which and waits for the state to change. */
	| { kind: 'wait'; what: 'reading' | 'adopting' | 'writing' | 'drawing' }
	/** Sources are read and no brand is started: adopt it from them. */
	| { kind: 'adopt' }
	/** Once after adoption: what was read, before anything is decided. */
	| { kind: 'show-read' }
	/** A reading the audit is not sure of: right, or not? */
	| { kind: 'confirm-reading'; finding: Finding }
	| { kind: 'finding'; finding: Finding }
	/** The logo. `ideas`: nothing is drawn yet. `drawn`: at least one drawing to choose from. */
	| { kind: 'logo'; phase: 'ideas' | 'drawn' }
	/** The sign-off, with the findings that stay open if the person signs now. */
	| { kind: 'sign-off'; leftOpen: Finding[] }
	| { kind: 'done' };

/**
 * What only the page knows. `way`: the answer to the first question, before any source or brand
 * says it. `later`: ids (`stepId`) of screens the person put off. `seen`: ids of screens shown once
 * (`show-read`). `busy`: names of tool calls running right now (`adopt_brand`, `propose_fonts`,
 * `draw_logo`, ...).
 */
export type GuideLocal = { way?: 'brand' | 'idea'; later?: string[]; seen?: string[]; busy?: string[] };

const strategyStep = (field: StrategyField): GuideStep =>
	field === 'competitors' || field === 'personality' ? { kind: 'pick-words', id: `strategy:${field}` } : { kind: 'ask-text', id: `strategy:${field}` };

const logoStep = (state: StudioState): GuideStep => ({ kind: 'logo', phase: state.board.logos.some((logo) => logo.drawn) ? 'drawn' : 'ideas' });

/** The screen of a step: the values, the options on the table, or the request for three. */
function stepScreen(draft: Draft, step: Step): GuideStep {
	if (step === 'values') return { kind: 'pick-many', id: 'values' };
	const options = (draft.options[step] ?? []) as Option[];
	return options.length ? { kind: 'pick-one', step, options, decided: draft.chosen[step] !== undefined } : { kind: 'propose', step };
}

/** A stable name for a screen: what `later` and `seen` hold, and what a back stack remembers. */
export function stepId(step: GuideStep): string {
	switch (step.kind) {
		case 'ask-text':
		case 'pick-words':
			return step.id;
		case 'pick-many':
			return 'step:values';
		// Asking for options and picking one are the same piece of work, put off or gone back to as one.
		case 'propose':
		case 'pick-one':
			return `step:${step.step}`;
		case 'logo':
			return 'step:logo';
		case 'confirm-reading':
		case 'finding':
			return `finding:${step.finding.id}`;
		case 'wait':
			return `wait:${step.what}`;
		default:
			return step.kind;
	}
}

/** A second look at a decided step is a finding of its own, and the gate of the step waits for it. */
const isSecondLook = (finding: Finding) => finding.id.startsWith('step-stale:');

/** The findings a gate lists as missing, or that block: the sign-off cannot happen while one is open. */
function needed(state: StudioState): (finding: Finding) => boolean {
	const lines = new Set(state.gates.flatMap((gate) => gate.missing));
	return (finding) => finding.severity === 'blocker' || isSecondLook(finding) || lines.has(missingLine(finding));
}

/**
 * The screens a finding stands for. One that merely restates an undecided step or the empty
 * strategy sections is that work itself; an unsure reading is a question; the rest are shown as
 * findings with their ways out.
 */
function screensOf(state: StudioState, draft: Draft, finding: Finding): GuideStep[] {
	if (finding.rule === 'captured-unsure') return [{ kind: 'confirm-reading', finding }];
	if (restatesRequirement(finding) && !isSecondLook(finding)) {
		if (finding.area === 'strategy') return missingStrategy(draft).map(strategyStep);
		if (finding.area === 'logo') return draft.chosen.logo === undefined ? [logoStep(state)] : [];
		const step = STEPS.find((entry) => entry === finding.area);
		return step && draft.chosen[step] === undefined ? [stepScreen(draft, step)] : [];
	}
	return [{ kind: 'finding', finding }];
}

/** What is on the table, as screens. */
const tableItems = (draft: Draft, skip?: Step): GuideStep[] =>
	onTable(draft)
		.filter((step) => step !== skip)
		.map((step) => stepScreen(draft, step));

/** A brand adopted from its material, in the order of `existingGuide` in `server/draft.ts`. */
function existingItems(state: StudioState, draft: Draft): GuideStep[] {
	return [
		...unsure(state.findings).map((finding): GuideStep => ({ kind: 'confirm-reading', finding })),
		...tableItems(draft),
		...open(state.findings, 'nice').flatMap((finding) => screensOf(state, draft, finding)),
		// The audit names every undecided area; this only holds when its findings did not arrive.
		...undecidedAreas(draft).flatMap((area): GuideStep[] =>
			area === 'strategy' ? missingStrategy(draft).map(strategyStep) : [area === 'logo' ? logoStep(state) : stepScreen(draft, area)]
		)
	];
}

/**
 * A brand from an idea: its order is enforced (`assertReady`), so only the step that is next is
 * offered, then what was opened again, then the findings about what is already decided.
 */
function freshItems(state: StudioState, draft: Draft): GuideStep[] {
	const next = state.next === 'start' ? nextStep(draft) : state.next;
	const items: GuideStep[] = [];
	if (next === 'strategy') items.push(...missingStrategy(draft).map(strategyStep));
	else if (next === 'logo') items.push(logoStep(state));
	else if (next !== 'done') {
		const options = next !== 'values' && draft.options[next]?.length;
		const again = state.findings.find((finding) => finding.id === `step-stale:${next}` && !finding.accepted);
		// A decided step that is next is marked for a second look: new options if they are there, else the question.
		if (draft.chosen[next] === undefined || options || !again) items.push(stepScreen(draft, next));
		else items.push({ kind: 'finding', finding: again });
	}
	items.push(...tableItems(draft, next === 'strategy' || next === 'logo' || next === 'done' ? undefined : next));
	items.push(
		...open(state.findings, 'nice')
			.filter((finding) => decidedArea(draft, finding.area))
			.flatMap((finding) => screensOf(state, draft, finding))
	);
	return items;
}

/** Each screen once, at its first place. */
function once(items: GuideStep[]): GuideStep[] {
	const seen = new Set<string>();
	return items.filter((step) => {
		const id = stepId(step);
		return seen.has(id) ? false : (seen.add(id), true);
	});
}

const leftOpen = (state: StudioState): Finding[] => open(state.findings, 'nice').filter((finding) => !restatesRequirement(finding) || isSecondLook(finding));

/** What a running tool call makes the person wait for, if anything. */
function waiting(busy: string[]): GuideStep | undefined {
	if (busy.includes('adopt_brand')) return { kind: 'wait', what: 'adopting' };
	if (busy.includes('draw_logo')) return { kind: 'wait', what: 'drawing' };
	if (busy.some((tool) => tool.startsWith('propose_') || tool === 'show_ideas' || tool === 'suggest')) return { kind: 'wait', what: 'writing' };
	return undefined;
}

/** Before a brand is started: the way in, the idea, or the sources up to adoption. */
function beforeBrand(state: StudioState, local: GuideLocal): GuideStep {
	if (local.way === 'idea') return { kind: 'ask-text', id: 'idea' };
	if (!state.sources.length) return local.way === 'brand' ? { kind: 'add-source' } : { kind: 'way' };
	if (stillReading(state.sources).length) return { kind: 'wait', what: 'reading' };
	return state.sources.some((source) => source.status === 'read') ? { kind: 'adopt' } : { kind: 'add-source' };
}

/**
 * The screens still ahead, in order, before the sign-off: those the person did not put off first,
 * then those put off. Empty when only the sign-off is left (or the brand is signed off).
 */
export function guideQueue(state: StudioState, local: GuideLocal = {}): GuideStep[] {
	const draft = state.draft;
	if (!draft || draft.published) return [];
	const later = new Set(local.later ?? []);
	const items = once(draft.path === 'existing' ? existingItems(state, draft) : freshItems(state, draft));
	const off = (step: GuideStep) => later.has(stepId(step));
	return [...items.filter((step) => !off(step)), ...items.filter(off)];
}

/**
 * Whether "Later" may be offered for a screen: not for what the sign-off needs (a step, a strategy
 * section, the logo, a blocking finding or one a gate lists), and not for screens that are no work
 * of their own.
 */
export function canPutOff(state: StudioState, step: GuideStep): boolean {
	switch (step.kind) {
		case 'pick-one':
			return step.decided;
		case 'pick-many':
			return state.draft?.chosen.values !== undefined;
		case 'confirm-reading':
		case 'finding':
			return !needed(state)(step.finding);
		default:
			return false;
	}
}

/** The one screen to show now. */
export function guideStep(state: StudioState, local: GuideLocal = {}): GuideStep {
	const draft = state.draft;
	const busy = waiting(local.busy ?? []);
	if (busy) return busy;
	if (!draft) return beforeBrand(state, local);
	if (draft.published) return { kind: 'done' };
	if (draft.path === 'existing' && untouched(draft) && !local.seen?.includes('show-read')) return { kind: 'show-read' };

	const later = new Set(local.later ?? []);
	const queue = guideQueue(state, local);
	const now = queue.find((step) => !later.has(stepId(step)));
	if (now) return now;
	// Everything left was put off. What the sign-off needs comes back before it; the rest is left open.
	const back = queue.find((step) => !canPutOff(state, step));
	if (back) return back;
	if (!readyToSignOff(state.gates)) {
		// The material itself is what is missing (every source removed, or a new one still being read).
		const collect = state.gates.find((gate) => gate.gate.id === 'collect');
		if (collect?.missing.length) return stillReading(state.sources).length ? { kind: 'wait', what: 'reading' } : { kind: 'add-source' };
		// A gate waits for something that was put off: it cannot stay put off after all.
		if (queue.length) return queue[0];
	}
	return { kind: 'sign-off', leftOpen: leftOpen(state) };
}

/** How far the brand is, counted in gates with nothing missing (as the studio's stepper counts). */
export function guideProgress(state: StudioState): { done: number; of: number } {
	if (!state.gates.length) return { done: 0, of: GATES.length };
	return { done: state.gates.filter((gate) => gate.missing.length === 0).length, of: state.gates.length };
}

/**
 * The screen an id names, as the state has it now: for going back to a screen whose work is done
 * (a decided step comes as `pick-one` with `decided` and whatever options are still there, an
 * accepted finding as itself). `undefined` when there is no such thing any more.
 */
export function stepOf(state: StudioState, id: string): GuideStep | undefined {
	const draft = state.draft;
	if (id === 'way' || id === 'add-source' || id === 'adopt' || id === 'show-read' || id === 'done') return { kind: id };
	if (id === 'idea') return { kind: 'ask-text', id };
	if (id === 'sign-off') return { kind: 'sign-off', leftOpen: leftOpen(state) };
	if (!draft) return undefined;
	if (id.startsWith('strategy:')) {
		const field = STRATEGY_FIELDS.find((entry) => `strategy:${entry}` === id);
		return field && strategyStep(field);
	}
	if (id.startsWith('finding:')) {
		const finding = state.findings.find((entry) => `finding:${entry.id}` === id);
		return finding && { kind: finding.rule === 'captured-unsure' ? 'confirm-reading' : 'finding', finding };
	}
	if (id === 'step:logo') return logoStep(state);
	const step = STEPS.find((entry) => `step:${entry}` === id);
	if (!step) return undefined;
	if (step === 'values' || draft.chosen[step] === undefined) return stepScreen(draft, step);
	return { kind: 'pick-one', step, options: (draft.options[step] ?? []) as Option[], decided: true };
}

/** The studio view that holds the same work as a screen. With the state, a wait names the view of what is next. */
export function viewOfStep(step: GuideStep, state?: StudioState): View {
	switch (step.kind) {
		case 'way':
		case 'add-source':
		case 'adopt':
			return 'collect';
		case 'ask-text':
		case 'pick-words':
			return step.id === 'idea' ? 'collect' : 'strategy';
		case 'pick-many':
			return 'values';
		case 'propose':
		case 'pick-one':
			return step.step;
		case 'logo':
			return 'logo';
		case 'show-read':
		case 'confirm-reading':
		case 'finding':
			return 'review';
		case 'wait':
			if (step.what === 'reading' || step.what === 'adopting') return 'collect';
			if (step.what === 'drawing') return 'logo';
			return state ? viewFor(state) : 'strategy';
		case 'sign-off':
		case 'done':
			return 'finish';
	}
}
