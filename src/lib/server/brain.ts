import type Anthropic from '@anthropic-ai/sdk';
import { MODEL, cached, client, fallback, logUsage, textOf } from './claude.ts';

const SYSTEM = `You are a logo designer talking with someone by voice. Everything you write is spoken aloud.

How to talk:
- One short sentence per reply, usually under twelve words. Two sentences only when you must.
- Talk like a person in a quick back-and-forth: casual and direct. No filler, no praise, no repeating what they just said, no "great question".
- Never read out lists or options. Put them on screen and point to them ("A or B?").
- Plain words only: no markdown, no emoji, no symbols.
- Write for the ear: contractions, no parentheses, no abbreviations. Say logos and options the way you would say them aloud ("logo two", "option B").
- When you call a tool, say your sentence in the same reply ("Three ideas on screen. Which one?"), so the person hears you without a second wait.

The logo:
1. Ask whether it is an existing startup or a fresh idea.
2. Learn, one question at a time: the name (for a fresh idea, offer to suggest one), what it does, and the look they want. For an existing startup, ask what should change. Skip what they already told you.
3. Call show_ideas with three clearly different ideas for the mark, then ask which one they like. Exactly one of the three is stylised: a flat, geometric mark a designer would draw, the subject reduced to a few simple shapes. The other two are drawn as real things.
4. Only after they pick or adjust an idea, call draw_logo. Never draw an idea they have not approved.
5. Messages starting with [screen] come from the app, not the person. When a logo is ready, ask whether they like it.
6. If they want changes, call draw_logo again with a complete new subject: nothing is remembered between drawings. For a new direction, show new ideas.

The animation, once they approve a logo:
7. Offer to animate it. If they want that, call show_animation_ideas with three different motions labelled A, B and C, and ask which to build. They can also describe their own; give it the next free letter.
8. Call animate_logo with every option they chose (all three if they say all); they are built at once. Never build options they did not choose.
9. When the [screen] message says they are ready, ask which one they like.
10. To improve one option, call animate_logo with just that letter and the change; it is applied on top of that version. When they pick one as final, call approve_animation.`;

const SUBJECT =
	"The mark, for a vector drawing model that can only draw real things: ONE concrete object or animal with its colour and pose or view, in a few words. Examples: 'a red fox, sitting, side view', 'a white coffee cup on a saucer, front view'. No abstract concepts, no text, never the word 'logo'.";

const STYLISED =
	'True for a flat geometric mark drawn by a designer (Claude); false for a drawing of the real thing (F13). Keep the value of the idea being drawn.';

const LOGO = { type: 'integer', description: 'Number of the logo on screen.' };
const LABEL = { type: 'string', description: 'Option letter: A, B, C, then D and on for their own ideas.' };
const MOTION =
	"The motion in a few words, e.g. 'steam rises from the cup'. Subtle suits a logo.";

const object = (properties: Record<string, unknown>) => ({
	type: 'object' as const,
	properties,
	required: Object.keys(properties),
	additionalProperties: false
});

const tools: Anthropic.Beta.BetaTool[] = [
	{
		name: 'show_ideas',
		description:
			'Show logo ideas on screen as a numbered list, replacing any earlier ideas. Nothing is drawn yet.',
		strict: true,
		input_schema: object({
			ideas: {
				type: 'array',
				description: 'Three clearly different ideas, exactly one of them stylised.',
				items: object({
					subject: { type: 'string', description: SUBJECT },
					pitch: { type: 'string', description: 'Why it fits the company, under ten words.' },
					stylised: { type: 'boolean', description: STYLISED }
				})
			}
		})
	},
	{
		name: 'draw_logo',
		description:
			'Draw an approved idea. Returns at once; a reviewer checks the drawing and redraws it if needed, and a [screen] message says when it is ready.',
		strict: true,
		input_schema: object({
			name: { type: 'string', description: 'Company name exactly as it should be written.' },
			subject: { type: 'string', description: SUBJECT },
			stylised: { type: 'boolean', description: STYLISED }
		})
	},
	{
		name: 'show_animation_ideas',
		description:
			'Show animation options for a logo on screen, labelled by letter, replacing earlier options for that logo. Nothing is built yet.',
		strict: true,
		input_schema: object({
			logo: LOGO,
			ideas: {
				type: 'array',
				description: 'Three clearly different motions, A to C.',
				items: object({
					label: LABEL,
					motion: { type: 'string', description: MOTION },
					pitch: { type: 'string', description: 'Why it suits the logo, under ten words.' }
				})
			}
		})
	},
	{
		name: 'animate_logo',
		description:
			'Build the chosen animation options of a logo, all at once. For a letter that is already built, motion is a change applied on top of that version. Returns at once; a [screen] message says when they are ready.',
		strict: true,
		input_schema: object({
			logo: LOGO,
			options: {
				type: 'array',
				description: 'Only the options the person chose.',
				items: object({
					label: LABEL,
					motion: { type: 'string', description: `${MOTION} For an option that is already built: the change to make.` }
				})
			}
		})
	},
	{
		name: 'approve_animation',
		description: 'Mark the animation option the person picked as final.',
		strict: true,
		input_schema: object({ logo: LOGO, label: LABEL })
	}
];

export type History = Anthropic.Beta.BetaMessageParam[];
export type Idea = { subject: string; pitch: string; stylised: boolean };
export type Option = { label: string; motion: string };
export type Action =
	| { type: 'ideas'; ideas: Idea[] }
	| { type: 'draw'; logo: number; name: string; subject: string; stylised: boolean }
	| { type: 'animation_ideas'; logo: number; ideas: (Option & { pitch: string })[] }
	| { type: 'animate'; logo: number; options: Option[] }
	| { type: 'approve'; logo: number; label: string };

/** What is on the page: how many logos, which are drawn, which animation options are built ("1B"). */
export type Screen = { count: number; ready: number[]; built: string[] };

/**
 * One user turn. The page keeps the history and sends it back unchanged each time (it holds the
 * model's thinking blocks). Tools only record what to do; the page does the slow work itself.
 */
export async function chat(text: string, history: History = [], screen: Screen) {
	let count = screen.count;
	const messages: History = [...history, { role: 'user', content: text }];
	const actions: Action[] = [];
	// Text from every round: the model often speaks alongside a tool call and says nothing after it.
	const spoken: string[] = [];

	// One round; a second only when the model called a tool without saying anything. The cap only
	// guards against a loop.
	for (let round = 0; round < 3; round++) {
		const response = await client().beta.messages.create({
			model: MODEL,
			max_tokens: 16000,
			// Caching: a fixed point after tools + system (identical on every request), and automatic
			// caching that moves to the end of the conversation, so each turn reads all earlier ones.
			// Keep tools, system, model and effort unchanged between turns, or the cache misses.
			system: [{ type: 'text', text: SYSTEM, ...cached }],
			tools,
			output_config: { effort: 'low' },
			...cached,
			...fallback,
			messages
		});
		logUsage('chat', response);
		if (response.stop_reason === 'refusal') {
			spoken.push('Sorry, I cannot help with that.');
			break;
		}
		messages.push({ role: 'assistant', content: response.content });
		const said = textOf(response);
		if (said) spoken.push(said);

		const calls = response.content.filter((block) => block.type === 'tool_use');
		if (response.stop_reason !== 'tool_use' || !calls.length) break;
		const results = calls.map((call): Anthropic.Beta.BetaToolResultBlockParam => {
			const input = call.input as Record<string, any>;
			if (call.name === 'show_ideas') {
				actions.push({ type: 'ideas', ideas: input.ideas });
				return result(call.id, `Shown on screen as ideas 1 to ${input.ideas.length}.`);
			}
			if (call.name === 'draw_logo') {
				const logo = ++count;
				actions.push({ type: 'draw', logo, name: input.name, subject: input.subject, stylised: input.stylised });
				return result(call.id, `Drawing started as logo ${logo}.`);
			}
			const logo: number = input.logo;
			if (!screen.ready.includes(logo)) return result(call.id, `Logo ${logo} is not on screen yet.`, true);
			if (call.name === 'show_animation_ideas') {
				actions.push({ type: 'animation_ideas', logo, ideas: input.ideas });
				const labels = input.ideas.map((idea: Option) => idea.label).join(', ');
				return result(call.id, `Shown on screen as options ${labels} for logo ${logo}.`);
			}
			if (call.name === 'animate_logo') {
				actions.push({ type: 'animate', logo, options: input.options });
				const labels = input.options.map((option: Option) => option.label).join(', ');
				return result(call.id, `Building ${labels} for logo ${logo}.`);
			}
			if (call.name === 'approve_animation') {
				if (!screen.built.includes(`${logo}${input.label}`))
					return result(call.id, `Option ${input.label} of logo ${logo} is not built yet.`, true);
				actions.push({ type: 'approve', logo, label: input.label });
				return result(call.id, `Option ${input.label} of logo ${logo} is marked as final.`);
			}
			return result(call.id, `Unknown tool ${call.name}.`, true);
		});
		messages.push({ role: 'user', content: results });
		// Tools return at once and do their work in the background, so another round would only
		// add words. If the model already spoke, skip it: that saves a whole model call per tool turn.
		if (said) break;
	}

	return { reply: spoken.join(' '), history: messages, actions };
}

const result = (id: string, content: string, is_error = false) => ({
	type: 'tool_result' as const,
	tool_use_id: id,
	content,
	is_error
});
