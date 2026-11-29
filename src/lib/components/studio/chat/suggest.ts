import { open } from '#lib/audit.ts';
import { STRATEGY_FIELDS, missingStrategy, type OptionStep, type Step } from '#lib/brand.ts';
import { VIEW_NAMES, type StudioState, type View } from '#lib/studio.ts';

/**
 * Replies the person can send with one click, under the conversation: what someone in their place
 * would most likely say next. They come from where the brand stands (the same state the "Next:"
 * line in `studio.state.guide` is made from: the next step, what is on the table, what is marked
 * for a second look) and from the panel that is open, since that is what the person is looking at.
 * Written as the person speaks, never naming a tool. Nothing here touches the page.
 */

const MAX = 3;

/** A step in a sentence: "typography", "colour". */
const word = (view: View) => VIEW_NAMES[view].toLowerCase();

const STRATEGY_WORDS: Record<(typeof STRATEGY_FIELDS)[number], string> = {
	purpose: 'why we exist',
	mission: 'our mission',
	vision: 'our vision',
	audience: 'who we are for',
	positioning: 'how we stand apart',
	competitors: 'our competitors',
	personality: 'our personality'
};

const isOptionStep = (view: View): view is OptionStep =>
	view !== 'values' && (['fonts', 'colors', 'roundness', 'surface', 'motion', 'voice', 'imagery'] as View[]).includes(view);

/** What fits the panel that is open, best first. */
function forView(state: StudioState, view: View): string[] {
	const draft = state.draft;
	if (!draft) return [];
	const sources = state.sources;
	const unread = sources.filter((source) => source.status === 'queued' || source.status === 'reading').length;
	const read = sources.filter((source) => source.status === 'read').length;
	const adopted = Object.keys(draft.origins ?? {}).length > 0;

	if (view === 'collect') {
		if (read && !adopted) return ['Take what was read into the brand', 'What did you find in the sources?'];
		if (unread) return ['What did you find so far?'];
		if (!sources.length) return ['What should I add first?'];
		return ['Is anything still missing from the sources?'];
	}
	if (view === 'review') {
		const findings = open(state.findings, 'nice');
		if (!findings.length) return [];
		return [open(state.findings).length ? 'What must be fixed first?' : 'Go through the findings with me', 'Explain the first finding'];
	}
	if (view === 'strategy') {
		const missing = missingStrategy(draft);
		if (!missing.length) return ['Read the strategy back to me'];
		// A brand from an idea has no material to fill from: offer to draft it instead.
		return [`Let's talk about ${STRATEGY_WORDS[missing[0]]}`, read ? 'Fill in what the material already says' : 'Draft it with me from the idea'];
	}
	if (view === 'values') {
		if (draft.chosen.values) return ['Why these values?'];
		if (draft.candidates.length) return ['Which five would you pick?', 'Suggest a few other values'];
		return ['Suggest values for us'];
	}
	if (view === 'logo') {
		const logos = state.board.logos;
		if (draft.chosen.logo !== undefined) return ['Can the logo move?'];
		const drawn = logos.filter((logo) => logo.drawn);
		if (drawn.length) return [`Let's use logo ${drawn[drawn.length - 1].n}`, 'Draw another idea'];
		if (state.board.ideas.length) return ['Draw the first idea', 'Show me three other ideas'];
		return ['Show me three logo ideas', 'We already have a logo'];
	}
	if (view === 'finish') {
		if (draft.published) return ['How do I build with the brand?'];
		return state.next === 'done' && !open(state.findings).length
			? ['Publish the design system', 'What can I download?']
			: ['What is still missing?'];
	}
	if (isOptionStep(view)) {
		const step: Step = view;
		if (draft.stale.includes(step)) return [`Keep the ${word(view)} as it is`, `Show me new ${word(view)} options`];
		if (draft.options[view]?.length) return ['Which one would you pick?', 'How do they differ?', 'Show me something different'];
		if (draft.chosen[view] !== undefined) return [`Why this ${word(view)}?`, `Let's change the ${word(view)}`];
		return [`Suggest three ${word(view)} options`];
	}
	return [];
}

/** Suggested replies for the state and the open panel: at most three, short, without repeats. */
export function suggestions(state: StudioState, view: View): string[] {
	const draft = state.draft;
	if (!draft) {
		const read = state.sources.some((source) => source.status === 'read');
		return read
			? ['Take what was read into the brand', 'We have more material', 'We are starting from an idea']
			: ['We already have a brand', 'We are starting from an idea', 'How does this work?'];
	}
	const all = forView(state, view);
	// When the person is looking somewhere else than where the work is, offer the way back.
	const next = state.next;
	if (next !== 'start' && next !== 'done' && next !== view) all.push(`Let's go on with the ${word(next)}`);
	if (next === 'done' && view !== 'finish' && !draft.published) all.push('What is left before we publish?');
	if (!all.length) all.push('What should we do next?');
	return [...new Set(all)].slice(0, MAX);
}

/**
 * Short words that English uses often and its neighbours do not ("in", "so", "was" and "an" are
 * German words too, so they are left out).
 */
const ENGLISH = new Set(
	'the and is are we our you your it this that what which with for of to on a my me i do does can not no yes please thanks how why have has'.split(' ')
);

/**
 * Whether the person writes English, judged from their last message of more than two words. The
 * suggested replies are English, so in another language they are left out rather than offered in
 * a language the person does not use.
 */
export function writesEnglish(messages: { role: string; text: string }[]): boolean {
	const last = [...messages].reverse().find((message) => message.role === 'user' && message.text.trim().split(/\s+/).length > 2);
	if (!last) return true;
	const words = last.text.toLowerCase().match(/\p{L}+/gu) ?? [];
	return words.filter((entry) => ENGLISH.has(entry)).length / Math.max(1, words.length) >= 0.15;
}
