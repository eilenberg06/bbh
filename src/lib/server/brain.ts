// The voice agent's side of a spoken conversation: the system prompt, the tools it is offered, and
// one turn through the model layer (Gemini, or Claude with only an Anthropic key).
import { MODEL as CLAUDE_MODEL } from './claude.ts';
import { claudeResult, geminiResult } from './llm/history.ts';
import { converse, describeError, type ConverseEvent, type History, type ToolCall, type ToolDef, type ToolResult, type TurnInput } from './llm/index.ts';
import { describe, tools as registry, type Action, type Screen } from './tools.ts';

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
2. Learn, one question at a time and in this order: the name first (for a fresh idea, offer to suggest one), then what it does, then the look they want. For an existing startup, ask what should change. Skip what they already told you.
3. Call show_ideas with three clearly different ideas for the mark, then ask which one they like. Exactly one of the three is stylised: a flat, geometric mark a designer would draw, the subject reduced to a few simple shapes. The other two are drawn as real things.
4. Only after they pick or adjust an idea, call draw_logo. Never draw an idea they have not approved. Asking about a logo that is not drawn yet ("animate logo two") is not approval: ask which idea to draw.
5. Messages starting with [screen] come from the app, not the person. When a logo is ready, ask whether they like it.
6. If they want changes, call draw_logo again with a complete new subject: nothing is remembered between drawings. For a new direction, show new ideas.

The animation, once they approve a logo:
7. Offer to animate it. If they want that, call show_animation_ideas with three different motions labelled A, B and C, and ask which to build. They can also describe their own; give it the next free letter.
8. Call animate_logo with every option they chose (all three if they say all); they are built at once. Never build options they did not choose.
9. When the [screen] message says they are ready, ask which one they like.
10. To improve one option, call animate_logo with just that letter and the change; it is applied on top of that version. When they pick one as final, call approve_animation.`;

// The tools come from the shared list; the agent's copies say that the work happens later.
// Only tools that return at once (`apply`) fit a spoken conversation. Built once, so the list is
// the same on every request (Claude's prompt cache).
const offered = registry.filter((tool) => tool.apply);
const tools: ToolDef[] = offered.map((tool) => ({
	name: tool.name,
	description: describe(tool, 'agent'),
	strict: true,
	input_schema: tool.input_schema
}));

/**
 * The history as the page last had it. A list of Claude messages is what the page held before the
 * model layer (a page left open across the change); anything else is not a history and starts over.
 */
export function historyFrom(value: unknown): History | null {
	if (Array.isArray(value)) return value.length ? { vendor: 'claude', model: CLAUDE_MODEL, messages: value } : null;
	if (!value || typeof value !== 'object') return null;
	const { vendor, model, messages } = value as Partial<History>;
	if ((vendor !== 'gemini' && vendor !== 'claude') || typeof model !== 'string' || !Array.isArray(messages)) return null;
	return { vendor, model, messages };
}

/**
 * The history with the results of its last tool calls added, in the vendor's own shape, so the
 * next turn starts from what the tools said and not from "not run". The vendor's fields stay as
 * they are: this only appends, as the layer itself does when results are its input.
 */
export function answered(history: History, results: ToolResult[]): History {
	if (!results.length) return history;
	const added = history.vendor === 'claude' ? [{ role: 'user', content: results.map(claudeResult) }] : results.map(geminiResult);
	return { ...history, messages: [...history.messages, ...added] };
}

/** How long one model round of a spoken turn may take. Rounds took 2 to 5 s with Gemini at low effort. */
export const ROUND_TIMEOUT = 40_000;

/** Said when the model gave nothing usable to say: an empty or cut-off answer. */
export const SAY_AGAIN = 'Sorry, could you say that again?';
/** Said when the tools ran but the model's words did not come (a failed or empty later round). */
export const ON_IT = 'On it.';

/**
 * One user turn. The page keeps the history and sends it back unchanged each time (it holds the
 * model's thinking blocks or thought signatures). Tools only record what to do; the page does the
 * slow work itself. `signal` stops the turn when the page has gone.
 */
export async function chat(text: string, given: unknown, screen: Screen, signal?: AbortSignal) {
	// A copy, because draw_logo counts the logos it starts within this turn.
	const live = { ...screen };
	let history = historyFrom(given);
	let input: TurnInput = text;
	const actions: Action[] = [];
	// Text from every round: the model often speaks alongside a tool call and says nothing after it.
	const spoken: string[] = [];

	// One round; another only when the model called a tool without saying anything, or a call
	// failed (so the model can put it right instead of claiming it worked). The cap guards a loop.
	// Results that no further round takes in; they are added to the history at the end.
	let unsent: ToolResult[] = [];
	for (let round = 0; round < 3; round++) {
		let done: Extract<ConverseEvent, { type: 'done' }> | undefined;
		try {
			// Effort low, and the same system, tools and model on every turn, or Claude's cache misses.
			const turn = { label: 'chat', system: SYSTEM, tools, history, input, effort: 'low' as const, maxTokens: 16000 };
			for await (const event of converse({ ...turn, signal, timeout: ROUND_TIMEOUT })) if (event.type === 'done') done = event;
		} catch (e) {
			// A first round that fails loses nothing: the page keeps its history and the turn's words.
			// A later one comes after tools that already ran: keep what they did.
			if (!round || !history) throw e;
			console.error(`[voice] chat round ${round + 1} failed, keeping what the tools did: ${describeError(e)}`);
			break;
		}
		unsent = [];
		if (!done) break;
		history = done.history;
		if (done.stop === 'refused') {
			spoken.push('Sorry, I cannot help with that.');
			break;
		}
		// A cut-off answer is not kept in the history and may stop mid-word: it is never spoken.
		if (done.stop === 'cut_off') break;
		const said = done.text.trim();
		if (done.stop !== 'tool_calls' || !done.calls.length) {
			if (said) spoken.push(said);
			break;
		}

		// Gemini sometimes makes the same call twice in one answer (seen with show_ideas); a second
		// draw_logo would draw the logo twice, so a repeat is answered without running it.
		const seen = new Set<string>();
		unsent = done.calls.map((call) => {
			const key = `${call.name} ${canonical(call.input)}`;
			if (seen.has(key)) return { id: call.id, text: 'Same as the call before it; done once.' };
			seen.add(key);
			return run(call, live, actions);
		});
		// Words said alongside a call that failed ("Three ideas on screen") would not be true.
		const failed = unsent.some((result) => result.isError);
		// Tools return at once and do their work in the background, so another round would only
		// add words. If the model already spoke, skip it: that saves a whole model call per tool turn.
		if (said && !failed) {
			spoken.push(said);
			break;
		}
		input = { results: unsent };
	}
	if (history && unsent.length) history = answered(history, unsent);

	// Silence is the worst answer in a spoken conversation: the person cannot tell it from a hang.
	const reply = spoken.join(' ') || (actions.length ? ON_IT : SAY_AGAIN);
	return { reply, history, actions };
}

/** JSON with the keys of every object in order, so two calls compare equal whatever order the model wrote. */
function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
	if (value && typeof value === 'object')
		return `{${Object.keys(value)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
			.join(',')}}`;
	return JSON.stringify(value);
}

function run(call: ToolCall, live: Screen, actions: Action[]): ToolResult {
	if (call.invalid) return { id: call.id, text: call.invalid, isError: true };
	const tool = offered.find((t) => t.name === call.name);
	if (!tool?.apply) return { id: call.id, text: `Unknown tool ${call.name}.`, isError: true };
	const outcome = tool.apply(call.input, live);
	if (outcome.action) actions.push(outcome.action);
	return { id: call.id, text: outcome.text, isError: outcome.isError };
}
