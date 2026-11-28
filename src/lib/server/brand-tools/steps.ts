import {
	STEPS,
	type Draft,
	type Imagery,
	type Label,
	type Option,
	type OptionStep,
	type Step,
	type StepValue,
	type Voice
} from '#lib/brand.ts';
import { PRESETS } from '#lib/presets.ts';
import { assertReady, assertThree, choose, keep, propose, requireDraft, saveDraft } from '../draft.ts';
import { brandUrl } from '../links.ts';
import { compactPreview, contactSheet, missing } from '../preview/index.ts';
import { object, type Reply, type Tool } from '../tool.ts';

/**
 * The tools for the steps where the person picks one of three options: four that pick from the
 * fixed sets (fonts, roundness, surface, motion), two the caller writes (voice, imagery), the one
 * that records a pick, and the one that hands out a preview as HTML (compact by default, see
 * `preview/`).
 */

const OPTION_STEPS = STEPS.filter((step): step is OptionStep => step !== 'values');

const LABEL = { type: 'string', description: 'Option letter: A, B or C, each used once.' };

const REASON = {
	type: 'string',
	description:
		'Why this option fits the brand, in one or two sentences for the person to read. Argue from the approved values and their keywords (and from earlier decisions where they matter), not from taste.'
};

const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const DISTANCE = {
	close: 'close to the category',
	between: 'related to the category but its own',
	apart: 'apart from the category'
};

/** What a decision is, in a few words. Used for option lines, for `choose` and for `get_brand`. */
const SUMMARY: { [S in OptionStep]: (value: StepValue[S]) => string } = {
	fonts: (fonts) => [fonts.heading, fonts.body, fonts.mono].map((face) => face.family).join(' / '),
	colors: ({ recipe, adjusted }) =>
		`anchor ${recipe.anchor}, ${recipe.harmony}, ${recipe.neutral} greys, ${DISTANCE[recipe.distance]}${adjusted.length ? ', changed by the server' : ''}`,
	roundness: (roundness) => `${roundness.title} (${roundness.radius})`,
	surface: (surface) => surface.title,
	motion: (motion) => `${motion.title} (${motion.duration})`,
	voice: (voice) => voice.traits.map((entry) => entry.trait).join(', '),
	imagery: (imagery) => `${imagery.summary} [${imagery.attributes.join(', ')}]`
};

export const summary = <S extends OptionStep>(step: S, value: StepValue[S]): string => SUMMARY[step](value);

/** An option by its title and what it is, without saying the same thing twice. */
const named = (step: OptionStep, { title, value }: Option) => {
	const what = summary(step, value as never);
	return what.startsWith(title) ? what : `${title} (${what})`;
};

/** Checks the labels and the texts every option has, and returns the options in the order A, B, C. */
function checked<T extends { label: string; title?: string; reason: string }>(options: T[]): (T & { label: Label })[] {
	const tidy = options.map((option) => ({
		...option,
		label: trimmed(option.label).toUpperCase(),
		title: trimmed(option.title) || undefined,
		reason: trimmed(option.reason)
	}));
	assertThree(tidy);
	for (const option of tidy) if (!option.reason) throw new Error(`Option ${option.label} needs a reason.`);
	return tidy.sort((a, b) => a.label.localeCompare(b.label)) as (T & { label: Label })[];
}

/**
 * Stores the options and answers with one line each, the address of the preview and, for the
 * steps that can be drawn without a browser (roundness and surface here), a picture of the three.
 */
async function table<S extends OptionStep>(draft: Draft, step: S, options: Option<S>[], origin: string): Promise<Reply> {
	propose(draft, step, options);
	await saveDraft(draft);
	const images = contactSheet(draft, step);
	return {
		text: [
			`Three options for ${step} are on the table:`,
			...options.map((option) => `${option.label}. ${named(step, option as Option)}. ${option.reason}`),
			`Preview: ${brandUrl(origin, `/brand/options/${step}`)}`
		].join('\n'),
		...(images.length ? { images } : {})
	};
}

type PresetStep = keyof typeof PRESETS;

/** The name an option gets when the caller gives no title. */
const NAME: { [S in PresetStep]: (preset: StepValue[S]) => string } = {
	fonts: (fonts) =>
		fonts.heading.family === fonts.body.family ? fonts.heading.family : `${fonts.heading.family} / ${fonts.body.family}`,
	roundness: (roundness) => roundness.title,
	surface: (surface) => surface.title,
	motion: (motion) => motion.title
};

/** A propose tool for a step that picks three presets from a fixed set by their ids. */
function presetTool<S extends PresetStep>(step: S, description: string, pick: string): Tool {
	const presets = PRESETS[step] as StepValue[S][];
	const ids = presets.map((preset) => preset.id).join(', ');
	return {
		name: `propose_${step}`,
		description: `${description} The three options replace earlier ones for this step, and nothing is decided until choose. Afterwards show the person the options (the preview page, or get_preview where the page cannot be opened) with your reasons and let them pick.`,
		input_schema: object({
			options: {
				type: 'array',
				description: 'Exactly three options with three different ids.',
				items: object(
					{
						label: LABEL,
						id: { type: 'string', description: `Id of the preset, as listed by get_presets. ${pick} Valid ids: ${ids}.` },
						reason: REASON,
						title: {
							type: 'string',
							description:
								"A short name for the option, two or three words. Leave it out to use the preset's own name."
						}
					},
					['title']
				)
			}
		}),
		async run({ options }, { origin }) {
			const draft = await requireDraft();
			assertReady(draft, step);
			const seen = new Set<string>();
			const resolved = checked(options as { label: string; id: string; reason: string; title?: string }[]).map(
				({ label, id, reason, title }) => {
					id = trimmed(id);
					const preset = presets.find((entry) => entry.id === id);
					if (!preset) throw new Error(`"${id}" is not a ${step} preset. Valid ids: ${ids}.`);
					if (seen.has(id)) throw new Error(`"${id}" is used twice. The three options need three different presets.`);
					seen.add(id);
					return { label, title: title ?? NAME[step](preset), reason, value: preset };
				}
			);
			return table(draft, step, resolved as Option<S>[], origin);
		}
	};
}

const WRITTEN =
	'The three options replace earlier ones for this step, and nothing is decided until choose. Afterwards show the person the options (the preview page, or get_preview where the page cannot be opened) and let them pick.';

const TITLE = { type: 'string', description: 'A short name for the option, two or three words.' };

/** A list of trimmed texts whose length must lie in a range. */
function several(list: unknown[], min: number, max: number, what: string, label: string): string[] {
	const items = list.map(trimmed).filter(Boolean);
	if (items.length < min || items.length > max)
		throw new Error(`Option ${label} needs ${min} to ${max} ${what}; it has ${items.length}.`);
	return items;
}

function need(value: unknown, what: string, label: string): string {
	const text = trimmed(value);
	if (!text) throw new Error(`Option ${label} needs ${what}.`);
	return text;
}

export const stepsTools: Tool[] = [
	presetTool(
		'fonts',
		'Put three font systems on the table. A font system is a heading, a body and a monospace typeface that work together; there are thirteen, listed by get_presets with their character and moods. Pick three that fit the keywords of the approved values and differ clearly from each other, for example in character (modern, premium, friendly, bold) or in how loud the headings are. Needs the values to be decided.',
		'Choose by matching its moods to the keywords of the brand values.'
	),
	presetTool(
		'roundness',
		'Put three corner-rounding steps on the table, from square to very round; get_presets lists the five. The radius applies to buttons, cards and inputs. Pick three that fit the values and the chosen fonts and are far enough apart to be told apart at a glance (neighbouring steps look alike). Needs fonts and colours to be decided.',
		'Sharper reads strict and technical, rounder reads friendly and playful.'
	),
	presetTool(
		'surface',
		'Put the surface styles on the table: how cards, buttons and layers are set off from the background (flat with hairlines, soft with shadows, or bold with thick outlines and hard shadows). There are exactly three presets, listed by get_presets, so propose all three and say for each how it would fit this brand; put the one you recommend as A. Needs roundness to be decided.',
		'Each of the three presets once.'
	),
	presetTool(
		'motion',
		'Put the motion styles on the table: how long transitions take and how they ease (calm, brisk, or expressive with a slight overshoot). There are exactly three presets, listed by get_presets, so propose all three and say for each how it would fit this brand; put the one you recommend as A. Needs the surface style to be decided.',
		'Each of the three presets once.'
	),
	{
		name: 'propose_voice',
		description: `Put three tones of voice on the table: how the brand sounds in writing. You write them. Each has three to five traits and the same three sample lines, written in that voice for this brand, so the person can compare like with like. Make the three clearly different (for example plain and factual, warm and encouraging, bold and witty), all true to the approved values and the personality in the strategy. Write the samples in the language the brand will speak to its audience. Needs motion to be decided. ${WRITTEN}`,
		input_schema: object({
			options: {
				type: 'array',
				description: 'Exactly three voices.',
				items: object({
					label: LABEL,
					title: TITLE,
					reason: REASON,
					traits: {
						type: 'array',
						description: 'Three to five traits of the voice.',
						items: object({
							trait: { type: 'string', description: "The trait in one or two words. Example: 'Direct'." },
							description: {
								type: 'string',
								description:
									"What it means in practice, as a rule a writer can follow. Example: 'Says the point first, in short sentences, without filler.'"
							}
						})
					},
					samples: object({
						headline: {
							type: 'string',
							description: "A headline for the brand's landing page in this voice, under ten words."
						},
						body: {
							type: 'string',
							description: 'Two or three sentences of running text in this voice, as they would follow the headline.'
						},
						button: {
							type: 'string',
							description: 'The label of the main button in this voice, one to three words.'
						}
					})
				})
			}
		}),
		async run({ options }, { origin }) {
			const draft = await requireDraft();
			assertReady(draft, 'voice');
			type Given = { label: string; title: string; reason: string } & Voice;
			const voices = checked(options as Given[]).map(({ label, title, reason, traits, samples }) => {
				const kept = traits
					.map((entry) => ({ trait: trimmed(entry.trait), description: trimmed(entry.description) }))
					.filter((entry) => entry.trait);
				if (kept.length < 3 || kept.length > 5)
					throw new Error(`Option ${label} needs 3 to 5 traits; it has ${kept.length}.`);
				for (const entry of kept)
					if (!entry.description) throw new Error(`Option ${label}: the trait "${entry.trait}" needs a description.`);
				return {
					label,
					title: need(title, 'a title', label),
					reason,
					value: {
						traits: kept,
						samples: {
							headline: need(samples.headline, 'a sample headline', label),
							body: need(samples.body, 'a sample body text', label),
							button: need(samples.button, 'a sample button label', label)
						}
					}
				};
			});
			return table(draft, 'voice', voices, origin);
		}
	},
	{
		name: 'propose_imagery',
		description: `Put three imagery styles on the table: what photographs and illustrations of the brand look like. You write them, as a description with keywords; no images are generated. Make the three clearly different (for example documentary photography, flat illustration, close-up product shots) and fitting the values, the palette and the voice already chosen. Needs the voice to be decided. ${WRITTEN}`,
		input_schema: object({
			options: {
				type: 'array',
				description: 'Exactly three imagery styles.',
				items: object({
					label: LABEL,
					title: TITLE,
					reason: REASON,
					summary: {
						type: 'string',
						description:
							"The style in one or two sentences: medium, subject, light and mood, concrete enough to brief a photographer or an image model. Example: 'Natural-light photographs of people mid-task in real workshops, shot close, with shallow depth and warm tones.'"
					},
					attributes: {
						type: 'array',
						description:
							"Three to six keywords that pin the style down. Example: ['natural light', 'candid', 'close crop', 'warm tones'].",
						items: { type: 'string' }
					}
				})
			}
		}),
		async run({ options }, { origin }) {
			const draft = await requireDraft();
			assertReady(draft, 'imagery');
			type Given = { label: string; title: string; reason: string } & Imagery;
			const styles = checked(options as Given[]).map(({ label, title, reason, summary, attributes }) => ({
				label,
				title: need(title, 'a title', label),
				reason,
				value: {
					summary: need(summary, 'a summary', label),
					attributes: several(attributes, 3, 6, 'attributes', label)
				}
			}));
			return table(draft, 'imagery', styles, origin);
		}
	},
	{
		name: 'choose',
		description:
			'Record the option the person picked for a step. Call it only after the person has seen the three options of that step and named one; never pick for them. The other two options of the step are deleted, so also remove any preview or artifact you showed for it. If the person wants a variation instead, propose three options again with the change and let them pick from those. Choosing again for a step that was already decided replaces the decision and marks the steps decided after it for a second look.',
		input_schema: object({
			step: {
				type: 'string',
				enum: OPTION_STEPS,
				description: 'The step the pick belongs to. Its options must be on the table (proposed and not yet chosen).'
			},
			label: { type: 'string', description: 'Letter of the option the person picked: A, B or C.' }
		}),
		async run({ step, label }: { step: OptionStep; label: string }) {
			const draft = await requireDraft();
			const picked = choose(draft, step, trimmed(label).toUpperCase() as Label);
			await saveDraft(draft);
			return {
				text: `Recorded for ${step}: option ${picked.label}, ${named(step, picked)}. The other options for ${step} were deleted.`
			};
		}
	},
	{
		name: 'keep',
		description:
			'Confirm a decision that is marked for a second look. A step gets that mark when a step before it was decided again, because the earlier change may have made it a poor fit. Show the person the decision next to what changed; if they want to keep it as it is, call this and the mark is removed. If they want something else, propose three options for the step again instead.',
		input_schema: object({
			step: { type: 'string', enum: STEPS, description: 'The decided step the person wants to keep as it is.' }
		}),
		async run({ step }: { step: Step }) {
			const draft = await requireDraft();
			keep(draft, step);
			await saveDraft(draft);
			return { text: `Kept ${step} as it is.` };
		}
	},
	{
		name: 'get_preview',
		description:
			"Get a preview of a step's options, or of the brand so far, as one small self-contained HTML document (a few kilobytes: inline styles, no scripts, light and dark shown together, fonts from Google Fonts). It is for clients that cannot open the local page whose address the propose tools return: show the HTML to the person as an artifact exactly as it is, and replace that artifact once the step is decided. Where the person can open the address in a browser, give them the address instead and do not call this. Call it once per page and only when you will show it. With full set to true it returns the whole options page instead (90 to 180 KB, every detail), only for a client that can show a large document without writing it out again.",
		input_schema: object(
			{
				page: {
					type: 'string',
					enum: ['brand', ...STEPS],
					description:
						"'brand' for the page of the whole brand as decided so far, or a step (values, fonts, colors, roundness, surface, motion, voice, imagery) for the options of that step that are on the table."
				},
				full: {
					type: 'boolean',
					description: 'True for the whole page instead of the compact one. Leave it out unless the compact preview is not enough.'
				}
			},
			['full']
		),
		async run({ page, full }: { page: 'brand' | Step; full?: boolean }, { origin }) {
			const draft = await requireDraft();
			const why = missing(draft, page);
			if (why) throw new Error(why);
			if (!full) return { text: await compactPreview(draft, page) };
			const address = brandUrl(origin, page === 'brand' ? '/brand/standalone' : `/brand/standalone/options/${page}`);
			let response: Response;
			try {
				response = await fetch(address, { signal: AbortSignal.timeout(20_000) });
			} catch (e) {
				throw new Error(`The preview could not be fetched from ${address}: ${e instanceof Error ? e.message : String(e)}`);
			}
			if (!response.ok)
				throw new Error(`The preview could not be fetched: ${address} answered ${response.status}. No HTML is available for this page.`);
			return { text: await response.text() };
		}
	}
];
