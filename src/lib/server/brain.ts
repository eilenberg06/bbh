import type Anthropic from '@anthropic-ai/sdk';
import { MODEL, client, fallback, textOf } from './claude.ts';

const SYSTEM = `You are a logo designer talking with someone by voice. Everything you write is spoken aloud.

How to talk:
- One short sentence per reply, usually under twelve words. Two sentences only when you must.
- Talk like a person in a quick back-and-forth: casual and direct. No filler, no praise, no repeating what they just said, no "great question".
- Never read out lists or options. Put them on screen with show_ideas and point to them.
- Plain words only: no markdown, no emoji, no symbols.

The flow:
1. Ask whether it is an existing startup or a fresh idea.
2. Learn, one question at a time: the name (for a fresh idea, offer to suggest one), what it does, and the look they want. For an existing startup, ask what should change. Skip what they already told you.
3. Call show_ideas with three clearly different ideas for the mark, then ask which one they like.
4. Only after they pick or adjust an idea, call draw_logo. Never draw an idea they have not approved.
5. Messages starting with [screen] come from the app, not the person. When a logo is ready, ask whether they like it.
6. If they want changes, call draw_logo again with a complete new subject: nothing is remembered between drawings. For a new direction, show new ideas.
7. Once they approve a logo, offer to animate it. If they agree, call animate_logo.`;

const SUBJECT =
	"The mark, for a vector drawing model that can only draw real things: ONE concrete object or animal with its colour and pose or view, in a few words. Examples: 'a red fox, sitting, side view', 'a white coffee cup on a saucer, front view'. No abstract concepts, no text, never the word 'logo'.";

const tools: Anthropic.Beta.BetaTool[] = [
	{
		name: 'show_ideas',
		description:
			'Show logo ideas on screen as a numbered list, replacing any earlier ideas. Nothing is drawn yet.',
		strict: true,
		input_schema: {
			type: 'object',
			properties: {
				ideas: {
					type: 'array',
					description: 'Three clearly different ideas.',
					items: {
						type: 'object',
						properties: {
							subject: { type: 'string', description: SUBJECT },
							pitch: { type: 'string', description: 'Why it fits the company, under ten words.' }
						},
						required: ['subject', 'pitch'],
						additionalProperties: false
					}
				}
			},
			required: ['ideas'],
			additionalProperties: false
		}
	},
	{
		name: 'draw_logo',
		description:
			'Draw an approved idea. Returns at once; a reviewer checks the drawing and redraws it if needed, and a [screen] message says when it is ready.',
		strict: true,
		input_schema: {
			type: 'object',
			properties: {
				name: { type: 'string', description: 'Company name exactly as it should be written.' },
				subject: { type: 'string', description: SUBJECT }
			},
			required: ['name', 'subject'],
			additionalProperties: false
		}
	},
	{
		name: 'animate_logo',
		description:
			'Make a looping SVG animation of a logo that is on screen. Returns at once; a [screen] message says when it is ready.',
		strict: true,
		input_schema: {
			type: 'object',
			properties: {
				logo: { type: 'integer', description: 'Number of the logo on screen.' },
				motion: {
					type: 'string',
					description: "The motion in a few words, e.g. 'steam rises from the cup'. Subtle suits a logo."
				}
			},
			required: ['logo', 'motion'],
			additionalProperties: false
		}
	}
];

export type History = Anthropic.Beta.BetaMessageParam[];
export type Idea = { subject: string; pitch: string };
export type Action =
	| { type: 'ideas'; ideas: Idea[] }
	| { type: 'draw'; logo: number; name: string; subject: string }
	| { type: 'animate'; logo: number; motion: string };

/**
 * One user turn. The page keeps the history and sends it back unchanged each time (it holds the
 * model's thinking blocks). Tools only record what to do; the page does the slow work itself.
 * `ready` lists the logo numbers already drawn, `count` how many logos exist on the page.
 */
export async function chat(text: string, history: History = [], count = 0, ready: number[] = []) {
	const messages: History = [...history, { role: 'user', content: text }];
	const actions: Action[] = [];
	let reply = '';

	// One round, or two when a tool is called. The cap only guards against a loop.
	for (let round = 0; round < 3; round++) {
		const response = await client().beta.messages.create({
			model: MODEL,
			max_tokens: 16000,
			system: SYSTEM,
			tools,
			output_config: { effort: 'low' },
			...fallback,
			messages
		});
		if (response.stop_reason === 'refusal') {
			reply = 'Sorry, I cannot help with that.';
			break;
		}
		messages.push({ role: 'assistant', content: response.content });
		reply = textOf(response);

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
				actions.push({ type: 'draw', logo, name: input.name, subject: input.subject });
				return result(call.id, `Drawing started as logo ${logo}.`);
			}
			if (call.name === 'animate_logo') {
				if (!ready.includes(input.logo))
					return result(call.id, `Logo ${input.logo} is not on screen yet.`, true);
				actions.push({ type: 'animate', logo: input.logo, motion: input.motion });
				return result(call.id, `Animating logo ${input.logo}.`);
			}
			return result(call.id, `Unknown tool ${call.name}.`, true);
		});
		messages.push({ role: 'user', content: results });
	}

	return { reply, history: messages, actions };
}

const result = (id: string, content: string, is_error = false) => ({
	type: 'tool_result' as const,
	tool_use_id: id,
	content,
	is_error
});
