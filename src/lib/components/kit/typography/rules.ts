import type { FontSystem } from '#lib/brand.ts';
import { nearestWeight, type Scale } from './scale.ts';
import { weightName } from './faces.ts';

/**
 * The rules for setting the brand's type, worked out from its faces and its scale so they say
 * what is true of this brand (a heading face with one weight gets a rule a variable sans does not).
 */

export type TypeRule = {
	id: string;
	title: string;
	/** The rule in a sentence or two. */
	text: string;
	/** CSS that keeps it, to copy, where there is any. */
	css?: string;
};

const named = (weight: number) => `${weightName(weight)} ${weight}`;

export function typeRules(fonts: FontSystem, scale: Scale): TypeRule[] {
	const { heading, body, mono } = fonts;
	const one = heading.family === body.family;
	const bodySize = scale.steps.find((step) => step.id === 'body')!;
	const smallest = Math.min(...scale.steps.map((step) => step.px));
	const headingWeight = scale.steps[0].weight;
	const rules: TypeRule[] = [];

	rules.push({
		id: 'measure',
		title: 'Keep lines between 45 and 75 characters',
		text: `Longer lines lose the reader on the way back; shorter ones break every few words. At ${bodySize.px} px, ${body.family} holds about 65 characters in 65ch.`,
		css: 'max-width: 65ch;'
	});

	rules.push(
		one
			? {
					id: 'pairing',
					title: `One family: ${heading.family}`,
					text: `Headings and text are both ${heading.family}. Headings stand apart by size and by ${named(headingWeight)}; never bring in a second family for emphasis.`
				}
			: {
					id: 'pairing',
					title: `${heading.family} for headings, ${body.family} for everything else`,
					text: `${heading.family} sets headings and display lines only, at ${named(headingWeight)}. Text, buttons, forms and tables are ${body.family}. Never set a paragraph in the heading face.`
				}
	);

	if (heading.weights.length === 1)
		rules.push({
			id: 'one-weight',
			title: `${heading.family} has one weight`,
			text: `It comes only in ${named(heading.weights[0])}. Never set it bold or italic: the browser would fake the shape. Switch faking off where headings are set.`,
			css: 'font-synthesis: none;'
		});

	const bold = body.weights.filter((weight) => weight >= 600);
	// A face loaded in 400 and 700 only has no 500: labels then share the reading weight, and the rule says two weights, not three.
	const reading = nearestWeight(body, 400);
	const labels = nearestWeight(body, 500);
	const strong = nearestWeight(body, 700);
	if (bold.length && labels !== reading && labels !== strong)
		rules.push({
			id: 'weights',
			title: 'Three weights of text',
			text: `${named(reading)} for reading, ${named(labels)} for interface labels and buttons, ${named(strong)} for the few words that must stand out. No other weights.`
		});
	else if (bold.length)
		rules.push({
			id: 'weights',
			title: 'Two weights of text',
			text: `${named(reading)} for reading and for interface labels, ${named(strong)} for the few words that must stand out. No other weights.`
		});
	else
		rules.push({
			id: 'weights',
			title: `${body.family} has no bold here`,
			text: `The text face is loaded in ${body.weights.map(named).join(', ')}. Make words stand out with the heading face or with colour, never with a faked bold.`,
			css: 'font-synthesis: none;'
		});

	rules.push({
		id: 'steps',
		title: 'Use the steps, and none in between',
		text: `The scale goes from ${scale.steps[0].px} px down to ${smallest} px. One display line per page at most, headings in order without skipping one, and nothing smaller than ${smallest} px.`
	});

	rules.push({
		id: 'mono',
		title: `${mono.family} for code only`,
		text: `Code, commands, and values a person copies (a colour, an address) are ${mono.family}. Not for headings, labels or decoration.`
	});

	return rules;
}
