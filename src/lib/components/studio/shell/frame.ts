import { STEPS, missingStrategy, nextStep, type Draft, type Option, type OptionStep, type Step } from '#lib/brand.ts';
import { open, type Finding } from '#lib/audit.ts';
import { GATES, SIGN_OFF_MISSING, STATUS_WORDS, isComplete, readyToSignOff, type Gate, type GateState } from '#lib/gates.ts';
import { VIEWS, VIEW_NAMES, type StudioState, type View } from '#lib/studio.ts';
import { themeVars, type Look } from '#lib/theme.ts';
import { converter } from 'culori';
import { phraseOf } from '#lib/components/studio/chat/tool-lines.ts';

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
		: GATES.map((gate, index) => ({ gate, reached: index === 0, passed: false, missing: [], status: index === 0 ? 'current' : 'later' }));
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
export function gateSummary(entry: GateEntry, entries: GateEntry[], started: boolean, draft: Draft | null = null): string {
	if (!started) return entry.index === 0 ? 'Start here' : '';
	const waiting = waitingOptions(draft).some(({ step }) => entry.views.includes(step));
	// The audit's words where they say the same thing; "New options" and "Second look" are the frame's.
	if (entry.passed) return waiting ? 'New options' : STATUS_WORDS.passed;
	const left = entry.missing.filter((line) => line !== SIGN_OFF_MISSING);
	// Decided, and marked because an earlier step was decided again: that, wherever the gate is.
	// "Later" is only for what was never decided.
	if (left.length && left.every(isStaleLine))
		// For a brand that exists the order is not enforced: the decision stands, it only wants a nod.
		return quietStale(draft) ? 'Decided, keep?' : 'Second look';
	if (!entry.reached) return doneWaiting(entry) ? STATUS_WORDS.ready : STATUS_WORDS.later;
	if (!left.length) return 'Ready to sign off';
	if (left.some((line) => /^(not decided|no final logo|strategy sections missing|no source)/.test(line))) return 'To do';
	if (left.some((line) => line.startsWith('still reading'))) return 'Reading';
	if (left.some(isStaleLine)) return 'Second look';
	return left.length === 1 ? '1 to settle' : `${left.length} to settle`;
}

/** A missing line that only says a decision was made before an earlier step changed. */
export const isStaleLine = (line: string) =>
	line.startsWith('worth a second look') || / (was|were) decided before an earlier step changed$/.test(line);

/**
 * A gate not reached yet whose own work is done: it only waits for the gates before it. The
 * audit's `status` says so (`ready`); a state without it is judged the same way: only a gate that
 * asks for something of its own can be done ahead of its turn.
 */
export const doneWaiting = (entry: GateEntry) =>
	entry.status
		? entry.status === 'ready'
		: !entry.passed && !entry.reached && entry.missing.length === 0 && entry.gate.needs.some((need) => need.kind !== 'audit' && need.kind !== 'signoff');

/** A gate whose own decision is made but marked for a second look (reached or not). */
export const decidedButStale = (entry: GateEntry) =>
	!entry.passed && entry.missing.some(isStaleLine) && entry.missing.filter((line) => line !== SIGN_OFF_MISSING).every(isStaleLine);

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

/**
 * The gate the open view belongs to; for a view no gate holds, the gate being worked on. The
 * review belongs to no gate: it is the audit over all of them, and a gate that is worked on in the
 * review only (the assets) borrows it. Saying "Gate 12 of 13: Assets" there would send a person
 * looking for their strategy finding under the assets.
 */
export function gateOfView(entries: GateEntry[], view: View): GateEntry | undefined {
	if (view === 'review') return undefined;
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
		if (waitingOptions(draft).length) return { tone: 'open', text: 'new options' };
		return all ? { tone: 'done', text: `${all} to look at` } : { tone: 'done', text: 'nothing open' };
	}
	if (view === 'finish') {
		if (draft.published) return isComplete(state.gates) ? { tone: 'done', text: 'signed off' } : { tone: 'open', text: 'changed since' };
		return readyToSignOff(state.gates) ? { tone: 'next', text: 'ready to sign off' } : { tone: 'later', text: 'not yet' };
	}
	if (view === 'strategy') {
		const gaps = missingStrategy(draft).length;
		return gaps ? { tone: nextStep(draft) === 'strategy' ? 'next' : 'open', text: `${gaps} of 7 open` } : { tone: 'done', text: 'filled' };
	}
	const step: Step | 'logo' = isStep(view) ? view : 'logo';
	if (step !== 'logo' && draft.stale.includes(step) && !draft.options[step as OptionStep]?.length)
		return quietStale(draft) ? { tone: 'done', text: 'decided, keep?' } : { tone: 'open', text: 'second look' };
	const waiting = step === 'values' ? draft.candidates.length : step === 'logo' ? 0 : (draft.options[step]?.length ?? 0);
	if (waiting) return { tone: 'open', text: step === 'values' ? `${waiting} candidate${waiting === 1 ? '' : 's'}` : 'options to pick' };
	if (draft.chosen[step] !== undefined)
		return { tone: 'done', text: draft.origins?.[step]?.from === 'captured' ? 'captured' : 'decided' };
	return nextStep(draft) === step ? { tone: 'next', text: 'next up' } : { tone: 'later', text: 'not yet' };
}

const TOOL_NAME = String.raw`\b[a-z]+(?:_[a-z]+)+\b`;

/**
 * A tool's refusal in words for the person. A tool's reply is written for the model: it names
 * tools, ids and addresses, and goes on with instructions. The person gets its first sentence with
 * those taken out, and the steps' names instead of their ids. (A reply that worked is never shown:
 * the panel shows what changed.)
 */
export function personError(text: string): string {
	const first = (text.trim().split(/\n\s*\n/)[0] ?? '').replace(/\s+/g, ' ');
	const sentence = first.split(/(?<=[.!?])\s/)[0] ?? '';
	const cleaned = sentence
		.replace(/\s*\([^)]*https?:\/\/[^)]*\)/g, '')
		.replace(/https?:\/\/[^\s)]+/g, '')
		.replace(new RegExp(String.raw`\s*\([^)]*${TOOL_NAME}[^)]*\)`, 'g'), '')
		.replace(new RegExp(String.raw`[,;]?\s*(?:or |and |then )?(?:call|calling|use|using|with|via|through|run)\s+${TOOL_NAME}`, 'gi'), '')
		.replace(new RegExp(TOOL_NAME, 'g'), '')
		.replace(/\b[a-z]+-[0-9a-f]{6,}\b/g, 'it')
		.replace(/\b(values|fonts|colors|roundness|surface|motion|voice|imagery)\b/g, (word) => STEP_WORDS[word] ?? word)
		.replace(/\s+([,.;:!?])/g, '$1')
		.replace(/[,;:]+(?=[.!?]|$)/g, '')
		.replace(/\s{2,}/g, ' ')
		.trim();
	// What lost its verb with the tool's name ("first.") says nothing to the person.
	if (cleaned.split(' ').length < 3) return 'That did not work.';
	// One short sentence, whatever it was given.
	const short = cleaned.length > 200 ? `${cleaned.slice(0, 199).replace(/\s+\S*$/, '')}…` : cleaned;
	const capital = short.charAt(0).toUpperCase() + short.slice(1);
	return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}

/**
 * What a finding asks the person to do. The audit's `fix` is written for a model and ends in a
 * tool's name ("… record it with set_strategy"); a person-facing `todo` is taken where the audit
 * gives one, else the sentences of `fix` that name no tool. Empty when nothing is left.
 */
export function todoOf(finding: Finding & { todo?: string }): string {
	if (finding.todo?.trim()) return finding.todo.trim();
	return withoutTools(finding.fix);
}

/**
 * Text written for a model, with what only a model can do taken out: a sentence that is an
 * instruction to call a tool goes, a closing "with set_strategy" goes, addresses go. What is left
 * reads for a person; it may be empty.
 */
export function withoutTools(text: string): string {
	const tool = new RegExp(TOOL_NAME);
	return text
		.split(/(?<=[.!?])\s+/)
		.map((sentence) => sentence.trim())
		.filter((sentence) => sentence && !new RegExp(String.raw`^(?:then |or |and )?(?:call|run|use)\s+${TOOL_NAME}`, 'i').test(sentence))
		.map((sentence) =>
			sentence
				.replace(/\s*\([^)]*https?:\/\/[^)]*\)/g, '')
				.replace(/https?:\/\/[^\s)]+/g, '')
				.replace(new RegExp(String.raw`\s*\([^)]*${TOOL_NAME}[^)]*\)`, 'g'), '')
				.replace(new RegExp(String.raw`[,;]?\s*(?:or |and |then )?(?:call|calling|use|using|with|via|through|run)\s+${TOOL_NAME}`, 'gi'), '')
				.replace(new RegExp(String.raw`:\s*${TOOL_NAME}(?:\s*(?:,|or|and)\s*${TOOL_NAME})*`, 'g'), '')
				.replace(/\s+([,.;:!?])/g, '$1')
				.replace(/[,;:]+(?=[.!?]|$)/g, '')
				.trim()
		)
		// What still names a tool, or lost its verb on the way, is for the model only.
		.filter((sentence) => sentence.split(' ').length >= 3 && !tool.test(sentence))
		.map((sentence) => (/[.!?]$/.test(sentence) ? sentence : `${sentence}.`))
		.join(' ');
}

/**
 * What is running, in words for the bar: `studio.busy` holds tool names, `chat` and `sources`.
 * Adopting a brand takes up to a minute with a real model; a pulsing line alone does not say that
 * the studio is at work, or on what.
 */
export function busyLine(busy: string[]): string {
	const names = [...new Set(busy)];
	if (!names.length) return '';
	const words = (name: string) =>
		name === 'chat' ? 'The assistant is at work' : name === 'sources' ? 'Adding material' : phraseOf({ name, input: {} }).doing;
	// The newest first: it is what the person just asked for.
	const [last, ...rest] = names.reverse();
	return rest.length ? `${words(last)}, and ${rest.length} more` : words(last);
}

/** Seconds as the bar shows them while something runs: nothing for the first few, then "12 s", "1 min 5 s". */
export function elapsedText(seconds: number): string {
	if (seconds < 5) return '';
	const s = Math.floor(seconds);
	return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

// ---------- what a brand that already exists is spared, and what must not be missed ----------

/**
 * Steps that are decided and still have options on the table: someone (the assistant, an MCP
 * client) proposed again at the person's request, and nobody picked. No gate holds such a step and
 * the audit has no finding for it, so without this a person could sign off and keep the old
 * decision without noticing (Ritter Sport, in the customer trial).
 */
export function waitingOptions(draft: Draft | null): { step: OptionStep; options: Option[] }[] {
	if (!draft) return [];
	return STEPS.filter((step): step is OptionStep => step !== 'values')
		.map((step) => ({ step, options: (draft.options[step] ?? []) as Option[] }))
		.filter(({ step, options }) => options.length > 0 && draft.chosen[step] !== undefined);
}

/**
 * For a brand that already exists, the order of the steps is not enforced, so a decision made
 * "before an earlier step changed" is no reason to look again: the frame says it quietly and keeps
 * it with one click instead of listing it as work. For a brand from an idea it stays work.
 */
export const quietStale = (draft: Draft | null) => draft?.path === 'existing';

/** The steps of a gate that are marked for a second look. */
export function staleOf(entry: GateEntry, draft: Draft | null): Step[] {
	if (!draft) return [];
	const steps = entry.gate.needs.flatMap((need) => (need.kind === 'steps' ? need.steps : []));
	return steps.filter((step) => draft.stale.includes(step));
}

const STEP_WORDS: Record<string, string> = Object.fromEntries(STEPS.map((step) => [step, VIEW_NAMES[step]]));

/**
 * A gate's missing line in the person's words: the step ids the gates and the audit write
 * ("colors: colors: options are on the table") become the steps' names, said once ("Colour:
 * options are on the table").
 */
export function needLine(line: string): string {
	const step = (word: string) => STEP_WORDS[word] ?? word;
	const prefixed = /^([a-z]+): \1(?=[: ])/.exec(line);
	let text = prefixed ? line.slice(prefixed[1].length + 2) : line;
	// The step at the start ("colors: ..." or "voice is not decided").
	text = text.replace(/^([a-z]+)(?=:| is | was )/, (word) => step(word));
	// A list of steps at the end ("not decided: voice, imagery").
	const tail = /: ([a-z]+(?:, [a-z]+)*)$/.exec(text);
	if (tail && tail[1].split(', ').every((word) => word in STEP_WORDS))
		text = text.slice(0, tail.index + 2) + tail[1].split(', ').map(step).join(', ');
	return text;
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

const toOklch = converter('oklch');

/**
 * True when a colour is a dark ground. In dark mode every ground is dark, but a brand that is light
 * on dark by nature (a captured site with a black page) has a dark ground in light mode too, and a
 * dark wordmark on it would vanish.
 */
export function darkGround(css: string): boolean {
	const color = toOklch(css);
	return color ? color.l < 0.5 : false;
}

/**
 * The mode the brand itself appears in (a site that is dark throughout); the studio opens in it.
 * While the colours are undecided, the mode its material was read in (`StudioState.preview`) counts.
 */
export const ownMode = (draft: Draft | null, preview?: { mode: 'light' | 'dark' } | null): 'light' | 'dark' =>
	draft?.chosen.colors ? (draft.chosen.colors.ownMode ?? 'light') : (preview?.mode ?? 'light');

/**
 * Puts a look on `<body>` (in the browser), so the page behind the frame, and a menu or dialog that
 * opens there, wear it too. Returns what takes it off again and leaves the body as it was found.
 */
export function wearOnBody(look: Look, mode: 'light' | 'dark'): () => void {
	const body = document.body;
	const root = document.documentElement;
	const vars = bodyVars(look, mode);
	const before = Object.keys(vars).map((name) => [name, body.style.getPropertyValue(name)] as const);
	const wasDark = body.classList.contains('dark');
	const scheme = root.style.colorScheme;
	for (const [name, value] of Object.entries(vars)) body.style.setProperty(name, value);
	body.classList.toggle('dark', mode === 'dark');
	body.classList.add('studio-body');
	root.style.colorScheme = mode;
	return () => {
		for (const [name, value] of before) {
			if (value) body.style.setProperty(name, value);
			else body.style.removeProperty(name);
		}
		body.classList.toggle('dark', wasDark);
		body.classList.remove('studio-body');
		root.style.colorScheme = scheme;
	};
}

/** How light a logo's ink is: the mean relative luminance of its visible pixels, 0 to 1; null when unknown. */
export type Ink = number | null;

const channel = (value: number) => {
	const c = value / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** The mean luminance of the visible pixels of RGBA data (what a canvas gives). */
export function inkOfPixels(data: ArrayLike<number>): Ink {
	let sum = 0;
	let weight = 0;
	for (let i = 0; i + 3 < data.length; i += 4) {
		const alpha = data[i + 3] / 255;
		if (alpha < 0.25) continue;
		sum += alpha * (0.2126 * channel(data[i]) + 0.7152 * channel(data[i + 1]) + 0.0722 * channel(data[i + 2]));
		weight += alpha;
	}
	return weight ? sum / weight : null;
}

/** Measures a loaded `<img>` (a logo from the brand's own address, so the canvas may be read). */
export function inkOf(img: HTMLImageElement): Ink {
	try {
		const canvas = document.createElement('canvas');
		const width = 48;
		const height = Math.max(1, Math.round((48 * (img.naturalHeight || 1)) / (img.naturalWidth || 1)));
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) return null;
		context.drawImage(img, 0, 0, width, height);
		return inkOfPixels(context.getImageData(0, 0, width, height).data);
	} catch {
		// A picture the canvas may not read: shown as it is.
		return null;
	}
}

/**
 * Which version of the logo reads on the bar. Until the logo is measured, the logo itself (it has
 * to load to be measured). On a dark ground a logo with dark ink gets the version made for dark
 * grounds; on a light ground a logo that is white or nearly gets the black one-colour version.
 */
export function logoFor(ink: Ink, dark: boolean, versions: { logo: string; onDark?: string; onLight?: string }): string {
	if (ink === null) return versions.logo;
	if (dark) return ink < 0.6 && versions.onDark ? versions.onDark : versions.logo;
	return ink > 0.75 && versions.onLight ? versions.onLight : versions.logo;
}

/**
 * Whether a logo that has no other version can be seen on the bar: dark ink is lost on a dark
 * ground, light ink on a light one. Unmeasured counts as readable (it is shown as it is).
 */
export const inkReads = (ink: Ink, dark: boolean): boolean => ink === null || (dark ? ink >= 0.25 : ink <= 0.6);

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

/**
 * The chosen logo for a frame on this mode's page, as the server measured it (`StudioState.frameLogo`),
 * with the brand's prefix (`at`): the file and the tile it sits on, `null` where no version reads (the
 * frame sets the initial), or `undefined` when there is no measure (no chosen logo, or an older state),
 * and the frame judges the logo it has itself.
 */
export function framePick(
	state: Pick<StudioState, 'logo' | 'frameLogo'>,
	mode: 'light' | 'dark',
	prefix: (path: string) => string
): { address: string; tile?: string } | null | undefined {
	if (!state.logo || !state.frameLogo) return undefined;
	const pick = state.frameLogo[mode];
	return pick ? { ...pick, address: prefix(pick.address) } : null;
}
