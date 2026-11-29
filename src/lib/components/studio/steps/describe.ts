import { CONFIDENT, STEPS, missingStrategy, type Draft, type Option, type OptionStep, type Origin, type Step } from '#lib/brand.ts';
import { converter, differenceEuclidean, parse } from 'culori';
import type { Source } from '#lib/intake.ts';
import { VIEW_NAMES } from '#lib/studio.ts';

/**
 * Words and small decisions the step panel needs, kept apart from the markup so they can be
 * tested: what stands in the way of a step, where an option or a decision came from, and how
 * sure the reading was.
 */

export const OPTION_STEPS = STEPS.filter((step): step is OptionStep => step !== 'values');

/** What a step is about, in a line under its name. */
export const STEP_PROMPTS: Record<OptionStep, string> = {
	fonts: 'The typefaces for headings, text and code.',
	colors: 'The brand colour and every colour of the interface, in light and dark.',
	roundness: 'How round the corners of buttons, cards and fields are.',
	surface: 'How cards and layers stand off the page: lines, shadows or bold outlines.',
	motion: 'How long things take to move, and how they ease.',
	voice: 'How the brand sounds when it writes.',
	imagery: 'What its photographs and illustrations look like.'
};

/** The steps "Suggest three" works for without a model; the other two are written. */
export const PICKED: readonly OptionStep[] = ['fonts', 'colors', 'roundness', 'surface', 'motion'];

/**
 * What has to be decided before a step can be proposed, or `undefined` if nothing. Mirrors
 * `assertReady` on the server: a brand that exists already may work in any order.
 */
export function blockedBy(draft: Draft, step: Step): 'strategy' | Step | undefined {
	if (draft.path === 'existing') return undefined;
	if (missingStrategy(draft).length) return 'strategy';
	return STEPS.slice(0, STEPS.indexOf(step)).find((earlier) => draft.chosen[earlier] === undefined);
}

export type Provenance = {
	/** The short label on the option: "As on your site", "Our proposal". */
	badge: string;
	/** Read from the material (true), or proposed or written. */
	captured: boolean;
	/** The names of the sources it was read from. */
	sources: string[];
	/** What exactly was seen, if the reading says. */
	note?: string;
	/** 0 to 100, for a reading. */
	confidence?: number;
	/** The reading is below the confidence from which it would stand on its own. */
	unsure: boolean;
};

/** Where the sources of a reading are, in the words of the badge. */
function placeOf(sources: Source[]): string {
	const kinds = new Set(sources.map((source) => source.kind));
	if (kinds.size === 1 && kinds.has('website')) return 'As on your site';
	if (kinds.size === 1 && kinds.has('pdf')) return 'As in your guidelines';
	if (kinds.has('website')) return 'As on your site';
	return 'From your material';
}

/** Where an option or a decision came from, for the person to see. */
export function provenance(origin: Origin | undefined, sources: Source[]): Provenance {
	if (!origin || origin.from === 'generated') return { badge: 'Our proposal', captured: false, sources: [], unsure: false };
	if (origin.from === 'person') return { badge: 'Your own', captured: false, sources: [], note: origin.note, unsure: false };
	const from = origin.sources.map((id) => sources.find((source) => source.id === id)).filter((source): source is Source => Boolean(source));
	return {
		badge: placeOf(from),
		captured: true,
		sources: from.map((source) => source.name),
		note: origin.note,
		confidence: Math.round(origin.confidence * 100),
		unsure: origin.confidence < CONFIDENT
	};
}

/** The reason the studio gives a voice or imagery the person wrote by hand (`written` in `server/studio/suggest.ts`). */
export const OWN_REASON = 'Written by the person in the studio.';

/**
 * Where a decision came from. The propose tools cannot carry an origin, so what the person wrote
 * by hand is known by the reason the studio gave it.
 */
export function decisionOrigin(draft: Draft, step: OptionStep): Origin | undefined {
	const origin = draft.origins?.[step];
	if (!origin && draft.reasons[step]?.reason === OWN_REASON) return { from: 'person', sources: [], confidence: 1 };
	return origin;
}

/** The line above the options: how many, and how the material and the proposals divide them. */
export function tableLine(options: Option[]): string {
	const read = options.filter((option) => option.origin?.from === 'captured').map((option) => option.label);
	const proposed = options.filter((option) => option.origin?.from !== 'captured').map((option) => option.label);
	const join = (labels: string[]) => (labels.length <= 1 ? labels.join('') : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`);
	if (!read.length)
		return options.length === 3 ? 'Three options, each shown in its own look on top of what is decided so far.' : `${options.length === 1 ? 'One option' : `${options.length} options`} on the table.`;
	if (!proposed.length)
		return read.length === 1
			? 'One reading of your material is on the table, and nothing to compare it with yet. Take it, or ask for other options.'
			: `${join(read)} are readings of your material.`;
	return `${join(read)} ${read.length === 1 ? 'is' : 'are'} what we read from your material; ${join(proposed)} ${proposed.length === 1 ? 'is' : 'are'} our ${proposed.length === 1 ? 'proposal' : 'proposals'}, an alternative or a repair.`;
}

/** The dark or light mode the studio is drawn in: the address says it, or a dark frame around the panel. */
export function modeOf(url: { searchParams: { get(name: string): string | null } }, element?: Element | null): 'light' | 'dark' {
	if (url.searchParams.get('mode') === 'dark') return 'dark';
	if (url.searchParams.get('mode') === 'light') return 'light';
	return element?.closest('.dark') ? 'dark' : 'light';
}

/** A hex colour typed by hand, tidied: `b4472b` and `#B4472B` both give `#B4472B`; anything else `undefined`. */
export function typedHex(text: string): string | undefined {
	const value = text.trim().replace(/^#?/, '#');
	if (/^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase();
	if (/^#[0-9a-f]{3}$/i.test(value))
		return `#${[...value.slice(1)].map((digit) => digit + digit).join('')}`.toUpperCase();
	return undefined;
}

/**
 * Whether an option's or a decision's badge says anything. Where every option is our proposal the
 * badge is noise; it is shown for a reading of the material, for what the person wrote, and for a
 * proposal only beside options of another origin (or on a brand built from its material, where
 * "proposed" is the exception).
 */
export function badgeShown(provenance: Provenance, others: Provenance[] = [], existing = false): boolean {
	if (provenance.captured || provenance.badge === 'Your own') return true;
	return existing || others.some((other) => other.badge !== provenance.badge);
}

/**
 * The draft the step specimens are drawn from. Their sample lines come from the brand's voice;
 * before a voice is decided the button would say "Get started" in English, whatever the brand's
 * language, so until the brand has words of its own the lines come from its strategy and the
 * button says only "→".
 */
export function specimenDraft(draft: Draft): Draft {
	if (draft.chosen.voice) return draft;
	const { purpose, mission, positioning } = draft.strategy;
	const first = (text: string | undefined, max: number) => {
		const plain = (text ?? '').trim().replace(/\s+/g, ' ');
		return plain.length <= max ? plain : `${plain.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
	};
	const samples = {
		headline: first(purpose || draft.idea, 72) || draft.name,
		body: first(mission || positioning || draft.idea, 220) || draft.name,
		button: '→'
	};
	return { ...draft, chosen: { ...draft.chosen, voice: { traits: [], samples } } };
}

const toLab = converter('oklab');
const apart = differenceEuclidean('oklab');

/**
 * The hex colours a decision's words name that the palette no longer has: an imagery "printed in
 * bracken #8C4A27" kept after the colour changed to moss. Shown beside "Keep" on a second look.
 */
export function lostColours(draft: Draft, step: OptionStep): string[] {
	const palette = draft.chosen.colors;
	if (step === 'colors' || !palette || draft.chosen[step] === undefined) return [];
	const words = JSON.stringify([draft.reasons[step], draft.chosen[step]]);
	const named = [...new Set((words.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? []).map(typedHex).filter((hex): hex is string => Boolean(hex)))];
	if (!named.length) return [];
	const have = [palette.recipe.anchor, ...Object.values(palette.light), ...Object.values(palette.dark)]
		.map((value) => toLab(parse(value)))
		.filter((colour): colour is NonNullable<typeof colour> => Boolean(colour));
	return named.filter((hex) => {
		const colour = toLab(parse(hex));
		return Boolean(colour) && !have.some((own) => apart(own, colour!) < 0.03);
	});
}

/** What to ask the studio's agent for, when a step is written rather than picked. */
export function askFor(step: OptionStep, draft: Draft): string {
	// Shown under "You", so no tool names; and it must not switch the conversation to English.
	const again = draft.chosen[step] !== undefined ? ' The current decision stays until I pick one.' : '';
	const tongue = ' Please answer in the language we have been speaking, and write the options in the brand’s own language.';
	if (step === 'voice') return `Please propose three tones of voice for ${draft.name}, each with traits and sample lines.${again}${tongue}`;
	if (step === 'imagery') return `Please propose three imagery styles for ${draft.name}.${again}${tongue}`;
	return `Please propose three options for the ${VIEW_NAMES[step].toLowerCase()} of ${draft.name}.${again}${tongue}`;
}

/**
 * Whether a brand colour is so light that it carries badly: its buttons get dark text, and links,
 * focus rings and chart lines in it barely show on a light page (none of these are checked for
 * contrast). By the WCAG relative luminance; `#FFE600` is light, `#B4472B` is not.
 */
export function tooLight(hex: string): boolean {
	const value = typedHex(hex);
	if (!value) return false;
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(value.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}
