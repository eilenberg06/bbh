import { STEPS, missingStrategy, nextStep, type Draft, type FontFace, type Step } from '#lib/brand.ts';
import { open } from '#lib/audit.ts';
import { GATES, SIGN_OFF_MISSING, isComplete, readyToSignOff, type Gate, type GateState } from '#lib/gates.ts';
import { VIEWS, type StudioState, type View } from '#lib/studio.ts';
import { themeVars, type Look } from '#lib/theme.ts';

/**
 * What the studio's frame works out from the state: which views belong to which gate, where each
 * view stands, and how the brand's look reaches the parts of the page that sit outside the frame
 * (fonts, `<body>`). Pure functions, so the frame stays a thin layer over them and they can be tested.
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

const facesOf = (look: Look): FontFace[] => [look.fonts.heading, look.fonts.body, look.fonts.mono];

/** True for a face that Google Fonts serves: every preset, and a captured face marked so. */
const onGoogle = (face: FontFace) => face.source === undefined || face.source === 'google';

/**
 * One Google Fonts stylesheet for the faces of a look that are there, or `null` when none is (a
 * brand set entirely in its own files). Faces from files are loaded by `fileFaces` instead.
 */
export function googleFontsHref(look: Look): string | null {
	const weights = new Map<string, Set<number>>();
	for (const face of facesOf(look).filter(onGoogle)) {
		const set = weights.get(face.family) ?? new Set<number>();
		for (const weight of face.weights) set.add(weight);
		weights.set(face.family, set);
	}
	if (!weights.size) return null;
	const families = [...weights].map(([family, set]) => {
		const list = [...set].sort((a, b) => a - b);
		return `family=${encodeURIComponent(family).replaceAll('%20', '+')}${list.length ? `:wght@${list.join(';')}` : ''}`;
	});
	return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}

export type FileFace = { family: string; url: string; weight: string; style: string };

/**
 * The font files of the faces a brand brought along, to register with the `FontFace` API (never
 * as CSS text built from captured values). Only addresses on this server or over HTTPS.
 */
export function fileFaces(look: Look): FileFace[] {
	const seen = new Set<string>();
	const faces: FileFace[] = [];
	for (const face of facesOf(look)) {
		if (face.source !== 'files') continue;
		for (const file of face.files ?? []) {
			const url = file.url.trim();
			if (!(url.startsWith('/') && !url.startsWith('//')) && !url.startsWith('https://')) continue;
			const key = `${face.family}|${url}|${file.weight}|${file.style}`;
			if (seen.has(key)) continue;
			seen.add(key);
			faces.push({ family: face.family, url, weight: file.weight || '400', style: file.style || 'normal' });
		}
	}
	return faces;
}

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
