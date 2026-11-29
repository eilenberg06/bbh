import { converter, formatHex, parse } from 'culori';
import type { ColorRecipe, Label, Option, Palette } from '#lib/brand.ts';
import { assertReady, assertThree, propose, updateDraft } from '../draft.ts';
import { brandUrl } from '../links.ts';
import { derivePalette } from '../palette.ts';
import { contactSheet } from '../preview/index.ts';
import { personal } from './steps.ts';
import { object, type Tool } from '../tool.ts';

/**
 * The colour step. The caller makes four small decisions per option (anchor, harmony, grey
 * temperature, distance to the category); `palette.ts` works out the shadcn/ui colour set from
 * them. So the descriptions below carry the method: they are all a model new to this app gets.
 */

const DISTANCES = ['close', 'between', 'apart'] as const;

const PLACE: Record<ColorRecipe['distance'], string> = {
	close: 'close to the category',
	between: 'between',
	apart: 'apart from the category'
};

type Proposal = { label: string; title: string; reason: string } & ColorRecipe;

const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** A token as a hex value, which is how people talk about colours. */
const hex = (value: string) => formatHex(parse(value))?.toUpperCase() ?? value;

const toRgb = converter('rgb');

/**
 * The primary as a hex value. Tokens are written with three decimals, which can move a channel by
 * a step; where that is the only difference, the anchor is shown as it was given.
 */
function primaryHex(token: string, anchor: string): string {
	const a = toRgb(parse(token));
	const b = toRgb(parse(anchor));
	if (!a || !b) return hex(token);
	const same = (['r', 'g', 'b'] as const).every((channel) => Math.abs(a[channel] - b[channel]) <= 2.5 / 255);
	return same ? hex(anchor) : hex(token);
}

/** One option in two or three lines: what was asked for, what came out, what the server changed. */
function lines({ label, title, value }: Option<'colors'>): string {
	const { recipe, light, dark, adjusted } = value;
	return [
		`${label}. ${title} (${PLACE[recipe.distance]}): anchor ${recipe.anchor}, ${recipe.harmony} harmony, ${recipe.neutral} greys.`,
		`   Primary ${primaryHex(light.primary, recipe.anchor)} in light mode and ${primaryHex(dark.primary, recipe.anchor)} in dark mode; accent surface ${hex(light.accent)} with text ${hex(light['accent-foreground'])}.`,
		...adjusted.map((line) => `   Changed by the server: ${line}`)
	].join('\n');
}

const failed = (palette: Palette) => palette.checks.filter((check) => !check.pass);

/** The two choices with a fixed set of answers, checked by name so a missing one is named. */
const FIELDS: [keyof Proposal, string[]][] = [
	['harmony', ['monochrome', 'analogous', 'complementary', 'triadic']],
	['neutral', ['warm', 'neutral', 'cool']]
];

export const colorsTools: Tool[] = [
	{
		name: 'propose_colors',
		description: [
			'Put three colour options on the table. You decide four things per option: one anchor (the brand colour), a harmony, a temperature for the greys, and how far the option sits from the colours usual in the category. The server works out the rest: the complete shadcn/ui colour set for light and dark mode (page, cards, primary, secondary, muted, accent, error red, borders, focus ring, five chart colours), with every text and background pair checked against WCAG AA (4.5 to 1). Where a pair would fail it shifts lightness and tells you what it changed, so pass that on.',
			'How to choose. Work from the approved values and from the competitors and their colours in the strategy (get_brand shows both). Translate each value into the three properties of a colour instead of reaching for stock meanings such as "blue means trust": hue (warm reds, oranges and yellows feel close and energetic; cool greens, blues and violets feel calm and distant), chroma (vivid is loud, young, bold; muted is quiet, mature, considered) and lightness (dark is serious and weighty; light is easy and open). Then look at what the competitors use and decide, per option, whether to fit in or stand out.',
			'The three options must differ in that distance, each value once: "close" stays near the hue family the category already uses, "apart" deliberately breaks with it, "between" is related but recognisably its own. Needs the fonts to be decided. The three options replace earlier colour options, and nothing is decided until choose. Afterwards show the person the options with your reasons and let them pick.'
		].join('\n\n'),
		input_schema: object({
			options: {
				type: 'array',
				description: 'Exactly three options, using the distances close, between and apart once each.',
				items: object({
					label: { type: 'string', description: 'Option letter: A, B or C, each used once.' },
					title: { type: 'string', description: "A short name for the palette, two or three words. Example: 'Harbour blue'." },
					reason: {
						type: 'string',
						description:
							"Why this palette fits, in one or two sentences for the person to read. Name the values that led to this hue, strength and lightness, and say how it sits against the competitors' colours recorded in the strategy."
					},
					anchor: {
						type: 'string',
						description:
							"The brand colour as a hex value, for example '#2F6FED'. Exactly one colour; everything else is derived from it. It becomes the primary colour (buttons, links, focus) as given, unless text on it would be unreadable; then the server shifts its lightness and says so. A light or vivid anchor (yellow, a pastel, a clear orange) is as valid as a dark one: it gets dark text on buttons, and links use a darker shade. Let the values decide lightness and chroma, not the contrast check. A grey, black or white has no hue, so the harmony has nothing to work with and the result is a greyscale theme."
					},
					harmony: {
						type: 'string',
						enum: ['monochrome', 'analogous', 'complementary', 'triadic'],
						description:
							"Where the accent and the chart colours come from, measured from the anchor's hue. monochrome: tints and shades of the one hue (focused, calm). analogous: adds neighbouring hues about 30 degrees away (harmonious, a little variety). complementary: adds the opposite hue (tension, energy). triadic: adds two hues 120 degrees apart (colourful, playful). In the interface the accent is only a quiet surface tint for hover states; the harmony shows at full strength in the chart colours."
					},
					neutral: {
						type: 'string',
						enum: ['warm', 'neutral', 'cool'],
						description:
							"Temperature of the greys: page background, borders, muted text. warm: a slight cream tint (human, paper-like). cool: a slight blue-grey tint (technical, crisp). neutral: a very faint tint of the anchor's own hue (the most restrained)."
					},
					distance: {
						type: 'string',
						enum: [...DISTANCES],
						description:
							"How far this option sits from the colours usual in the brand's category, judged against the competitors in the strategy. close: fits in. between: related but its own. apart: breaks with the category on purpose. It is recorded with the option and does not change the maths; the anchor you pick is what makes it true."
					}
				})
			}
		}),
		run: ({ options }, { origin }) => updateDraft((draft) => {
			assertReady(draft, 'colors');
			if (!Array.isArray(options)) throw new Error('Give exactly three options, labelled A, B and C.');
			const tidy = (options as Proposal[])
				.map((option) => ({ ...option, label: trimmed(option.label).toUpperCase() }))
				.sort((a, b) => a.label.localeCompare(b.label));
			assertThree(tidy);

			const given = tidy.map((option) => `${option.label} ${option.distance}`).join(', ');
			if (DISTANCES.some((distance) => tidy.filter((option) => option.distance === distance).length !== 1))
				throw new Error(
					`The three options are meant to differ in how far they sit from what is usual in the brand's category, so use each distance once: one close, one between, one apart. Given: ${given}.`
				);

			const proposed: Option<'colors'>[] = tidy.map((option) => {
				const title = trimmed(option.title);
				const reason = trimmed(option.reason);
				if (!title || !reason) throw new Error(`Option ${option.label} needs a title and a reason.`);
				// Named here, before the maths: its own message ("Unknown neutral "undefined"") does not say what to send.
				for (const [field, allowed] of FIELDS)
					if (!allowed.includes(option[field] as string))
						throw new Error(
							`Option ${option.label}: the field ${field} is ${option[field] === undefined ? 'missing' : `"${String(option[field])}", which is not one of them`}: give one of ${allowed.join(', ')}.`
						);
				const recipe: ColorRecipe = {
					anchor: trimmed(option.anchor),
					harmony: option.harmony,
					neutral: option.neutral,
					distance: option.distance
				};
				try {
					return { label: option.label as Label, title, reason, value: derivePalette(recipe) };
				} catch (e) {
					throw new Error(`Option ${option.label}: ${e instanceof Error ? e.message : String(e)}`);
				}
			});

			// The maths is meant to make every pair pass. If one ever does not, the caller should know.
			const unreadable = proposed.flatMap((option) =>
				failed(option.value).map(
					(check) => `${option.label}: ${check.text} on ${check.on} in ${check.mode} mode is ${check.ratio} to 1`
				)
			);
			propose(draft, 'colors', personal(proposed, options));
			const images = contactSheet(draft, 'colors');
			// Close and apart are placements against the competitors' colours; without them nobody can check one.
			const competitors = draft.strategy.competitors ?? [];
			const unknown = competitors.filter((entry) => !entry.colors || /^unknown$/i.test(entry.colors.trim()));
			const blind = !competitors.length || unknown.length === competitors.length;
			return {
				text: [
					'Three colour options are on the table:',
					...proposed.map(lines),
					unreadable.length
						? `Below 4.5 to 1 and worth mentioning: ${unreadable.join('; ')}.`
						: 'Every text and background pair reaches 4.5 to 1 in light and dark mode.',
					blind
						? `The competitors' colours are ${competitors.length ? 'unknown' : 'not recorded'}, so whether an option is close to the category or apart from it cannot be checked. Do not claim a placement: say so to the person, and look the colours up or ask for them, record them with set_strategy, and propose again.`
						: unknown.length
							? `The colours of ${unknown.map((entry) => entry.name).join(', ')} are unknown, so the placements are judged against the others only.`
							: '',
					`Preview: ${brandUrl(origin, '/brand/options/colors')}`
				]
					.filter(Boolean)
					.join('\n'),
				...(images.length ? { images } : {})
			};
		})
	}
];
