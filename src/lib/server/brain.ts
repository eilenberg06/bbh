import type Anthropic from '@anthropic-ai/sdk';
import { MODEL, client, fallback, textOf } from './claude.ts';
import { describe, tools as registry, type Action, type Screen } from './tools.ts';

const SYSTEM = `You are a logo designer talking with someone by voice. Everything you write is spoken aloud.

How to talk:
- One short sentence per reply, usually under twelve words. Two sentences only when you must.
- Talk like a person in a quick back-and-forth: casual and direct. No filler, no praise, no repeating what they just said, no "great question".
- Never read out lists or options. Put them on screen and point to them ("A or B?").
- Plain words only: no markdown, no emoji, no symbols.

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

// The tools come from the shared list; the agent's copies say that the work happens later.
const tools: Anthropic.Beta.BetaTool[] = registry.map((tool) => ({
	name: tool.name,
	description: describe(tool, 'agent'),
	strict: true,
	input_schema: tool.input_schema
}));

export type History = Anthropic.Beta.BetaMessageParam[];

/**
 * One user turn. The page keeps the history and sends it back unchanged each time (it holds the
 * model's thinking blocks). Tools only record what to do; the page does the slow work itself.
 */
export async function chat(text: string, history: History = [], screen: Screen) {
	// A copy, because draw_logo counts the logos it starts within this turn.
	const live = { ...screen };
	const messages: History = [...history, { role: 'user', content: text }];
	const actions: Action[] = [];
	// Text from every round: the model often speaks alongside a tool call and says nothing after it.
	const spoken: string[] = [];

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
			spoken.push('Sorry, I cannot help with that.');
			break;
		}
		messages.push({ role: 'assistant', content: response.content });
		const said = textOf(response);
		if (said) spoken.push(said);

		const calls = response.content.filter((block) => block.type === 'tool_use');
		if (response.stop_reason !== 'tool_use' || !calls.length) break;
		const results = calls.map((call): Anthropic.Beta.BetaToolResultBlockParam => {
			const tool = registry.find((t) => t.name === call.name);
			if (!tool) return result(call.id, `Unknown tool ${call.name}.`, true);
			const outcome = tool.apply(call.input, live);
			if (outcome.action) actions.push(outcome.action);
			return result(call.id, outcome.text, outcome.isError);
		});
		messages.push({ role: 'user', content: results });
	}

	return { reply: spoken.join(' '), history: messages, actions };
}

const result = (id: string, content: string, is_error = false) => ({
	type: 'tool_result' as const,
	tool_use_id: id,
	content,
	is_error
});
