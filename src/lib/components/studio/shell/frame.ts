import { STEPS, missingStrategy, nextStep, type Draft, type Step } from '#lib/brand.ts';
import { open } from '#lib/audit.ts';
import { GATES, SIGN_OFF_MISSING, isComplete, readyToSignOff, type Gate, type GateState } from '#lib/gates.ts';
import { VIEWS, type StudioState, type View } from '#lib/studio.ts';
import { themeVars, type Look } from '#lib/theme.ts';

/**
 * What the studio's frame works out from the state: which views belong to which gate, where each
 * view stands, and how the brand's look reaches `<body>`, which sits outside the frame (the faces
 * are loaded the way `Chrome` loads them, with `fontsHref` and `fontFaceCss` from `theme.ts`). Pure functions, so the frame stays a thin layer over them and they can be tested.
 */

/**
 * The views a gate is worked on in, read from what the gate needs, so the stepper follows any
 * list of gates in `GATES` without knowing it. The sign-off is given in the finish; a gate that
 * only asks for the audit (the brand's pictures and material) is worked on in the review. The last
 * gate holds the finish in any case, so it always has a home.
 */
export function viewsOf(gate: Gate, last = false): View[] {
	const views: View[] = [];
	for (const need of gate.needs) {
		if (need.kind === 'material') views.push('collect');
		else if (need.kind === 'strategy') views.push('strategy');
		else if (need.kind === 'steps') views.push(...need.steps);
		else if (need.kind === 'logo') views.push('logo');
		else if (need.kind === 'signoff') views.push('finish');
	}
	if (!views.length) views.push('review');
	if (last && !views.includes('finish')) views.push('finish');
	// In the studio's own order, each once.
	return VIEWS.filter((view) => views.includes(view));
}

export type GateEntry = GateState & { index: number; views: View[]; current: boolean };

/**
 * The gates for the stepper. Before a brand is started the state has none; the stepper then shows
 * the same gates, none reached but the first, each saying what it is about.
 */
export function gateEntries(state: StudioState): GateEntry[] {
	const states: GateState[] = state.gates.length
		? state.gates
		: GATES.map((gate, index) => ({ gate, reached: index === 0, passed: false, missing: [] }));
	const current = states.findIndex((entry) => !entry.passed);
	return states.map((entry, index) => ({
		...entry,
		index,
		views: viewsOf(entry.gate, index === states.length - 1),
		current: index === current
	}));
}

/**
 * A gate in a word or two for the stepper's line. A gate not reached yet whose own work is done
 * (an existing brand brings its look before its strategy) says so instead of only "later".
 */
export function gateSummary(entry: GateEntry, entries: GateEntry[], started: boolean): string {
	if (!started) return entry.index === 0 ? 'Start here' : '';
	if (entry.passed) return 'Passed';
	if (!entry.reached) return entry.missing.length ? 'Later' : 'Done, waits';
	const left = entry.missing.filter((line) => line !== SIGN_OFF_MISSING);
	if (!left.length) return 'Ready to sign off';
	if (left.some((line) => /^(not decided|no final logo|strategy sections missing|no source)/.test(line))) return 'To do';
	if (left.some((line) => line.startsWith('still reading'))) return 'Reading';
	if (left.some((line) => line.startsWith('worth a second look'))) return 'Second look';
	return left.length === 1 ? '1 to settle' : `${left.length} to settle`;
}

/**
 * What the stepper lists under "Still needed" for a gate. A gate that asks for the audit over the
 * whole brand (the sign-off) would repeat every blocker of the gates before it, which can be dozens
 * while the brand is far from ready; it lists them as a count that leads to the review instead,
 * and keeps its own lines (the sign-off itself).
 */
export function stillNeeded(entry: GateEntry): { lines: string[]; elsewhere: number } {
	const wide = entry.gate.needs.some((need) => need.kind === 'audit' && !need.areas);
	if (!wide) return { lines: entry.missing, elsewhere: 0 };
	const own = entry.missing.filter((line) => line === SIGN_OFF_MISSING);
	return { lines: own, elsewhere: entry.missing.length - own.length };
}

/** Views that no gate holds; the frame still offers them, beside the stepper. */
export function looseViews(entries: GateEntry[]): View[] {
	const held = new Set(entries.flatMap((entry) => entry.views));
	return VIEWS.filter((view) => !held.has(view) && view !== 'review');
}

/** The gate the open view belongs to; for a view no gate holds, the gate being worked on. */
export function gateOfView(entries: GateEntry[], view: View): GateEntry | undefined {
	return entries.find((entry) => entry.views.includes(view)) ?? entries.find((entry) => entry.current) ?? entries.at(-1);
}

/** Where to go when a gate is picked: its first view that is not done, else its first. */
export function entryView(state: StudioState, entry: GateEntry): View {
	return entry.views.find((view) => viewStatus(state, view).tone !== 'done') ?? entry.views[0] ?? 'collect';
}

export type ViewStatus = {
	/** done: decided or finished. open: something waits for the person. next: the next one up. later: not yet. */
	tone: 'done' | 'open' | 'next' | 'later';
	/** A few words for the person. */
	text: string;
};

const isStep = (view: View): view is Step => (STEPS as readonly string[]).includes(view);

/** Where one view stands, in a few words. */
export function viewStatus(state: StudioState, view: View): ViewStatus {
	const draft = state.draft;
	if (view === 'collect') {
		const read = state.sources.filter((source) => source.status === 'read').length;
		const reading = state.sources.filter((source) => source.status === 'queued' || source.status === 'reading').length;
		if (reading) return { tone: 'open', text: `reading ${reading}` };
		if (read) return { tone: 'done', text: `${read} read` };
		if (draft?.path === 'fresh' || (draft && draft.path === undefined)) return { tone: 'done', text: 'from an idea' };
		return { tone: draft ? 'next' : 'open', text: state.sources.length ? 'nothing read' : 'nothing yet' };
	}
	if (!draft) return { tone: 'later', text: 'after the start' };
	if (view === 'review') {
		const blocking = open(state.findings, 'blocker').length;
		const all = open(state.findings, 'nice').length;
		if (blocking) return { tone: 'open', text: `${blocking} blocking` };
		return all ? { tone: 'done', text: `${all} to look at` } : { tone: 'done', text: 'nothing open' };
	}
	if (view === 'finish') {
		if (draft.published) return isComplete(state.gates) ? { tone: 'done', text: 'signed off' } : { tone: 'open', text: 'changed since' };
		return readyToSignOff(state.gates) ? { tone: 'next', text: 'ready to sign off' } : { tone: 'later', text: `${state.completeness}% complete` };
	}
	if (view === 'strategy') {
		const gaps = missingStrategy(draft).length;
		return gaps ? { tone: nextStep(draft) === 'strategy' ? 'next' : 'open', text: `${gaps} of 7 open` } : { tone: 'done', text: 'filled' };
	}
	const step: Step | 'logo' = isStep(view) ? view : 'logo';
	if (step !== 'logo' && draft.stale.includes(step)) return { tone: 'open', text: 'second look' };
	const waiting = step === 'values' ? draft.candidates.length : step === 'logo' ? 0 : (draft.options[step]?.length ?? 0);
	if (waiting) return { tone: 'open', text: step === 'values' ? `${waiting} candidate${waiting === 1 ? '' : 's'}` : 'options to pick' };
	if (draft.chosen[step] !== undefined)
		return { tone: 'done', text: draft.origins?.[step]?.from === 'captured' ? 'captured' : 'decided' };
	return nextStep(draft) === step ? { tone: 'next', text: 'next up' } : { tone: 'later', text: 'not yet' };
}

/** The tool's reply without the "Next: ..." line and other paragraphs after the first, for a short notice. */
export function noticeLine(text: string): string {
	const first = text.split(/\n\s*\n/)[0] ?? '';
	return first
		.split('\n')
		.filter((line) => !/^next:/i.test(line.trim()))
		.join(' ')
		.trim();
}

// ---------- the look outside the frame ----------

/**
 * The variables `<body>` gets, so menus and dialogs that open at its end wear the brand too. As in
 * `Theme`: a shadow of `none` would take the focus ring down with it in Tailwind's shadow list.
 */
export function bodyVars(look: Look, mode: 'light' | 'dark'): Record<string, string> {
	const vars = themeVars(look, mode);
	for (const name of ['--shadow-sm', '--shadow-md', '--shadow-lg']) if (vars[name] === 'none') vars[name] = '0 0 #0000';
	return vars;
}

/** The first letter of a name, for a mark while there is no logo. */
export const monogram = (name: string | undefined) => (name?.trim().match(/\p{L}|\p{N}/u)?.[0] ?? '').toUpperCase();

/** The brand's name in an MCP server name: lower case, words joined by dashes. */
export const serverName = (draft: Draft | null) =>
	(draft?.name ?? 'brand')
		.normalize('NFKD')
		.replace(/[^\w\s-]/g, '')
		.trim()
		.toLowerCase()
		.replace(/[\s_]+/g, '-')
		.replace(/-+/g, '-') || 'brand';
