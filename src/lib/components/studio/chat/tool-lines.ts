import type { Finding } from '#lib/audit.ts';
import type { Source } from '#lib/intake.ts';
import type { ChatTool, View } from '#lib/studio.ts';

/**
 * What the assistant did, in the person's words: a tool call becomes one quiet line in the
 * conversation ("Picked option B for typography") instead of a tool name with its input. Each tool
 * of the shared list (`src/lib/server/tools.ts` and the lists it joins) has its three forms: while
 * it runs, once it worked, and when it did not. A tool this file does not know still gets a plain
 * line made from its name, so a new tool never shows up as JSON. Nothing here touches the page.
 */

/** The three ways a line can read. */
export type Phrase = { doing: string; done: string; failed: string };

/** What a line can look up to name things: the sources and findings the studio shows. */
export type Known = { sources?: Source[]; findings?: Finding[] };

export type ToolLine = {
	/** The line as it reads now. */
	text: string;
	state: 'running' | 'done' | 'failed';
	/** Why it did not work, in a sentence, when it failed. */
	reason?: string;
};

/** The steps and areas as a sentence says them. */
const AREA_WORDS: Record<string, string> = {
	strategy: 'the strategy',
	values: 'the values',
	fonts: 'typography',
	colors: 'colour',
	roundness: 'roundness',
	surface: 'surface',
	motion: 'motion',
	voice: 'voice',
	imagery: 'imagery',
	logo: 'the logo',
	assets: 'the assets',
	sources: 'the sources',
	brand: 'the whole brand'
};

const STRATEGY_WORDS: Record<string, string> = {
	purpose: 'purpose',
	mission: 'mission',
	vision: 'vision',
	audience: 'audience',
	positioning: 'positioning',
	competitors: 'competitors',
	personality: 'personality'
};

/** What three options of a step are called when they are put on the table. */
const OPTION_WORDS: Record<string, string> = {
	fonts: 'font systems',
	colors: 'colour palettes',
	roundness: 'roundness steps',
	surface: 'surface styles',
	motion: 'motion styles',
	voice: 'tones of voice',
	imagery: 'imagery styles'
};

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Shortens something that came from the model so a line stays one line. */
export function clip(text: string, max = 60): string {
	const flat = text.replace(/\s+/g, ' ').trim();
	if (flat.length <= max) return flat;
	const cut = flat.slice(0, max - 1);
	const space = cut.lastIndexOf(' ');
	return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

const quoted = (text: string, max?: number) => `“${clip(text, max)}”`;

/** "a, b and c" */
export function joined(items: string[]): string {
	if (items.length <= 1) return items[0] ?? '';
	return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const area = (value: unknown) => AREA_WORDS[str(value)] ?? (str(value) ? str(value) : 'it');

/** An option letter as the person reads it. Anything that is not one letter is left out. */
const letter = (value: unknown) => {
	const text = str(value).toUpperCase();
	return /^[A-Z]$/.test(text) ? text : '';
};

function host(address: string): string {
	try {
		return new URL(/^[a-z]+:\/\//i.test(address) ? address : `https://${address}`).host.replace(/^www\./, '') || address;
	} catch {
		return address;
	}
}

function sourceName(id: unknown, known: Known): string {
	const source = known.sources?.find((entry) => entry.id === str(id));
	return source ? quoted(source.name, 40) : 'a source';
}

function findingName(id: unknown, known: Known): string {
	const finding = known.findings?.find((entry) => entry.id === str(id));
	return finding ? quoted(finding.title, 50) : 'a finding';
}

/** Makes the three forms from a verb's forms and the rest of the sentence. */
const say = (doing: string, done: string, base: string, rest: string): Phrase => {
	const tail = rest ? ` ${rest}` : '';
	return { doing: `${doing}${tail}`, done: `${done}${tail}`, failed: `Could not ${base}${tail}` };
};

/** A look at something that changes nothing: the same words before and after. */
const look = (what: string): Phrase => say('Looking at', 'Looked at', 'look at', what);

function addedSource(input: Record<string, unknown>): string {
	const kind = str(input.kind);
	const file = input.file && typeof input.file === 'object' ? str((input.file as Record<string, unknown>).name) : '';
	if (file) return `the file ${quoted(file, 40)}`;
	if (kind === 'website' && str(input.url)) return `the website ${host(str(input.url))}`;
	if (kind === 'social' && str(input.url)) return `the profile ${host(str(input.url))}`;
	if (kind === 'text') return str(input.name) ? `the text ${quoted(str(input.name), 40)}` : 'a text';
	return 'a source';
}

function proposed(step: string, input: Record<string, unknown>): Phrase {
	const count = list(input.options).length || 3;
	const what = OPTION_WORDS[step] ?? `options for ${area(step)}`;
	return say('Putting', 'Put', 'put', `${count === 3 ? 'three' : count} ${what} on the table`);
}

const PHRASES: Record<string, (input: Record<string, unknown>, known: Known) => Phrase> = {
	// The logo tools (tools.ts).
	show_ideas: ({ ideas }) => {
		const n = list(ideas).length;
		return say('Showing', 'Showed', 'show', n === 3 ? 'three logo ideas' : n ? `${n} logo ideas` : 'logo ideas');
	},
	draw_logo: ({ subject, stylised }) =>
		say('Drawing', 'Drew', 'draw', `${stylised === true ? 'a stylised mark' : 'a logo'}${str(subject) ? `: ${clip(str(subject), 48)}` : ''}`),
	show_animation_ideas: ({ logo }) =>
		say('Showing', 'Showed', 'show', `ways to animate${num(logo) ? ` logo ${num(logo)}` : ' the logo'}`),
	animate_logo: ({ logo, options }) => {
		const labels = list(options)
			.map((option) => letter((option as Record<string, unknown>)?.label))
			.filter(Boolean);
		const which = labels.length ? ` (${labels.length === 1 ? 'option' : 'options'} ${joined(labels)})` : '';
		return say('Animating', 'Animated', 'animate', `${num(logo) ? `logo ${num(logo)}` : 'the logo'}${which}`);
	},
	approve_animation: ({ logo, label }) =>
		say(
			'Approving',
			'Approved',
			'approve',
			`${letter(label) ? `animation ${letter(label)}` : 'the animation'}${num(logo) ? ` of logo ${num(logo)}` : ''}`
		),

	// The brand builder (brand-tools/).
	start_brand: ({ name, replace }) => {
		const called = str(name) ? quoted(str(name), 40) : 'the brand';
		return replace === true
			? say('Starting over with', 'Started over with', 'start over with', called)
			: say('Starting', 'Started', 'start', called);
	},
	rename_brand: ({ name }) => say('Renaming', 'Renamed', 'rename', `the brand to ${str(name) ? quoted(str(name), 40) : 'its name'}`),
	set_strategy: (input) => {
		const fields = Object.keys(input).filter((key) => key in STRATEGY_WORDS).map((key) => STRATEGY_WORDS[key]);
		return say('Writing down', 'Wrote down', 'write down', fields.length ? `the ${joined(fields)}` : 'the strategy');
	},
	propose_values: ({ candidates }) => {
		const n = list(candidates).length;
		return say('Putting', 'Put', 'put', `${n ? `${n} candidate values` : 'candidate values'} on the table`);
	},
	set_values: ({ values }) => {
		const names = list(values)
			.map((value) => str((value as Record<string, unknown>)?.value))
			.filter(Boolean);
		return say('Recording', 'Recorded', 'record', names.length ? `the values ${clip(joined(names), 70)}` : 'the values');
	},
	get_brand: () => look('the brand so far'),
	get_presets: () => look('the presets'),
	propose_fonts: (input) => proposed('fonts', input),
	propose_colors: (input) => proposed('colors', input),
	propose_roundness: (input) => proposed('roundness', input),
	propose_surface: (input) => proposed('surface', input),
	propose_motion: (input) => proposed('motion', input),
	propose_voice: (input) => proposed('voice', input),
	propose_imagery: (input) => proposed('imagery', input),
	choose: ({ step, label }) =>
		say('Picking', 'Picked', 'pick', `${letter(label) ? `option ${letter(label)}` : 'an option'} for ${area(step)}`),
	keep: ({ step }) => say('Keeping', 'Kept', 'keep', `${area(step)} as it is`),
	dismiss_options: ({ step }) => say('Setting aside', 'Set aside', 'set aside', `the open options for ${area(step)}`),
	set_fonts: ({ heading, body }) => {
		const faces = [str(heading) && `headings in ${str(heading)}`, str(body) && `text in ${str(body)}`].filter(Boolean);
		return say('Setting', 'Set', 'set', faces.length ? `the typefaces: ${faces.join(', ')}` : 'the typefaces');
	},
	set_colors: () => say('Writing down', 'Wrote down', 'write down', 'what the colours are for'),
	get_preview: ({ page }) => look(str(page) === 'brand' || !str(page) ? 'the preview of the brand' : `the preview of ${area(page)}`),
	choose_logo: ({ logo }) => say('Making', 'Made', 'make', `${num(logo) ? `logo ${num(logo)}` : 'the logo'} the brand's logo`),
	export_brand: () => say('Gathering', 'Gathered', 'gather', 'the downloads'),
	get_guide: () => look('the method'),

	// Collecting (intake/tools.ts).
	add_source: (input) => say('Adding', 'Added', 'add', addedSource(input)),
	list_sources: () => look('the sources'),
	get_source: ({ id }, known) => say('Reading', 'Read', 'read', sourceName(id, known)),
	remove_source: ({ id }, known) => say('Removing', 'Removed', 'remove', sourceName(id, known)),
	read_source_again: ({ id }, known) => say('Reading', 'Read', 'read', `${sourceName(id, known)} again`),
	generate_pictures: ({ count, subjects }) => {
		const n = list(subjects).length || num(count) || 3;
		return say('Generating', 'Generated', 'generate', `${n} picture${n === 1 ? '' : 's'} in the imagery style`);
	},
	redo_picture: ({ id }, known) => say('Making', 'Made', 'make', `${sourceName(id, known)} again`),
	get_upload_link: () => say('Making', 'Made', 'make', 'a link to upload files'),

	// Adopting (adopt/tools.ts).
	adopt_brand: ({ redo }) => {
		const areas = list(redo).map(area);
		return areas.length
			? say('Reading', 'Read', 'read', `${joined(areas)} from the material again`)
			: say('Taking', 'Took', 'take', 'what was read into the brand');
	},

	// The audit and the gates (audit/tools.ts).
	review_brand: ({ area: which }) =>
		say('Going through', 'Went through', 'go through', `what is missing, unclear or wrong${str(which) ? ` in ${area(which)}` : ''}`),
	apply_fix: ({ finding, label }, known) =>
		say('Applying', 'Applied', 'apply', `${letter(label) ? `way out ${letter(label)}` : 'a way out'} for ${findingName(finding, known)}`),
	accept_finding: ({ finding }, known) => say('Accepting', 'Accepted', 'accept', `${findingName(finding, known)} as it is`),
	reopen_finding: ({ finding }, known) => say('Opening', 'Opened', 'open', `${findingName(finding, known)} again`),
	get_gates: () => look('the gates'),
	publish_brand: () => say('Signing off', 'Signed off', 'sign off', 'the design system'),
	unpublish_brand: () => say('Taking', 'Took', 'take', 'the design system back to a draft'),

	// The capture of a website (capture/tools.ts).
	capture_brand: ({ url }) => say('Capturing', 'Captured', 'capture', str(url) ? `the website ${host(str(url))}` : 'the website'),
	get_capture_status: () => look('how the capture is going'),
	list_captures: () => look('the captures'),
	get_captured_brand: () => look('the captured brand'),
	curate_capture: () => say('Noting', 'Noted', 'note', 'decisions on the capture'),
	export_claude_design: () => say('Exporting', 'Exported', 'export', 'the capture as a design system'),
	record_asset_uploads: () => say('Recording', 'Recorded', 'record', 'the uploaded assets'),
	export_brand_to_claude_design: () => say('Exporting', 'Exported', 'export', 'the brand as a design system'),

	// Building with the brand (build/tools/), read only.
	get_design_system: () => look('the design system'),
	get_tokens: ({ format }) => look(str(format) ? `the tokens as ${clip(str(format), 24)}` : 'the tokens'),
	list_components: () => look('the components'),
	get_component: ({ name }) => look(str(name) ? `the component ${quoted(str(name), 32)}` : 'a component'),
	list_assets: () => look('the assets'),
	get_asset: ({ name }) => look(str(name) ? `the asset ${quoted(str(name), 32)}` : 'an asset'),
	get_voice: () => look('the voice'),
	check_on_brand: () => say('Checking', 'Checked', 'check', 'the code against the brand'),
	check_copy: () => say('Checking', 'Checked', 'check', 'the text against the voice'),

	// Not a tool: the studio's own "Write three for me" request, named in `studio.busy` so the bar says what is running.
	write_three: () => say('Writing', 'Wrote', 'write', 'three drafts')
};

/** A tool this file has no words for: its name as words, never its input. */
function fallback(name: string): Phrase {
	const words = name.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase() || 'a tool';
	return { doing: `Working: ${words}`, done: `Done: ${words}`, failed: `Did not work: ${words}` };
}

export function phraseOf(tool: Pick<ChatTool, 'name' | 'input'>, known: Known = {}): Phrase {
	const make = Object.hasOwn(PHRASES, tool.name) ? PHRASES[tool.name] : undefined;
	if (!make) return fallback(tool.name);
	try {
		return make(tool.input && typeof tool.input === 'object' ? tool.input : {}, known);
	} catch {
		// Input of a shape no tool accepts: still a line, never a crash in the middle of a reply.
		return fallback(tool.name);
	}
}

/** The first sentence of what a tool said, for the reason a call did not work. */
export function firstSentence(text: string, max = 160): string {
	const flat = text.replace(/\s+/g, ' ').trim();
	const end = flat.search(/[.!?](\s|$)/);
	return clip(end === -1 ? flat : flat.slice(0, end + 1), max);
}

/** The line for one call the assistant made, as it reads now. */
export function toolLine(tool: ChatTool, known: Known = {}): ToolLine {
	const phrase = phraseOf(tool, known);
	if (tool.text === undefined) return { text: phrase.doing, state: 'running' };
	if (tool.isError) return { text: phrase.failed, state: 'failed', reason: firstSentence(tool.text) || undefined };
	return { text: phrase.done, state: 'done' };
}

/**
 * What came of a card the person answered, in their words, from the tool and its input like the
 * lines above ("Picked option A for colour."). Never the tool's own reply: that is written for the
 * model ("Recorded for colors: option A, ... The other options for colors were deleted.").
 */
export function answeredLine(confirm: { tool: string; input: Record<string, unknown>; state: string }, known: Known = {}): string {
	const phrase = phraseOf({ name: confirm.tool, input: confirm.input }, known);
	if (confirm.state === 'declined') return 'Not done: you said no.';
	if (confirm.state === 'superseded') return 'No longer open: a newer request replaced it.';
	if (confirm.state === 'failed') return `${phrase.failed}.`;
	return `${phrase.done}.`;
}

/** The tools that have words in this file, for the test that keeps it in step with the server. */
export const KNOWN_TOOLS = Object.keys(PHRASES);

/**
 * Where on screen a call's result is, for the tools that put something there for the person to
 * look at: options on the table, logo ideas and drawings, generated pictures, the review. The
 * studio moves to it after the turn, and the line offers "See them". Other tools have no place.
 */
export function viewOfTool(tool: Pick<ChatTool, 'name' | 'isError' | 'text'>): View | undefined {
	if (tool.isError || tool.text === undefined) return undefined;
	const step = tool.name.match(/^propose_(values|fonts|colors|roundness|surface|motion|voice|imagery)$/)?.[1];
	if (step) return step as View;
	if (tool.name === 'show_ideas' || tool.name === 'draw_logo') return 'logo';
	if (tool.name === 'generate_pictures' || tool.name === 'redo_picture') return 'imagery';
	if (tool.name === 'review_brand') return 'review';
	return undefined;
}

/** The view a whole reply leads to: the last of its calls that has one. */
export const viewOfReply = (tools: ChatTool[] = []): View | undefined => tools.map(viewOfTool).filter((view) => view !== undefined).at(-1);
