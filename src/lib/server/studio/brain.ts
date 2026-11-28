import type { ChatEvent, ChatMessage, ChatTool } from '#lib/studio.ts';
import { callTool } from '../call.ts';
import { converse, describeError, llmAvailable, type ConverseEvent, type History, type Part, type ToolCall, type ToolResult } from '../llm/index.ts';
import { perBrand } from '../brands/context.ts';
import { whatNext } from '../method.ts';
import { loadConversation, saveConversation, type Conversation, type Unreported } from './history.ts';
import { SPOKEN_NOTE, SYSTEM, TOOLS, offered, standing } from './prompt.ts';

/**
 * The studio's own agent: one turn of the conversation, from what the person said to the reply.
 * The model (Gemini, or Claude when only its key is set; `llm/`) gets the method as its system
 * prompt and the shared tools; every tool it calls runs through `callTool`, as a click in a panel
 * does, so the panels update while it works. A turn streams `ChatEvent`s and is stored as it goes,
 * so a reload in the middle shows what happened so far. One turn runs at a time per brand; brands
 * do not wait for each other.
 */

/** The same on every turn, like the system prompt and the tools, or Claude's cache misses. */
const EFFORT = 'medium' as const;
const MAX_TOKENS = 16000;
/** Tool rounds in one turn. An existing brand's first turn takes about six (sources, adopt, review). */
const MAX_ROUNDS = 16;
/** One model call; the tools have their own limits (a logo can take minutes). */
const ROUND_TIMEOUT_MS = 3 * 60_000;
/** What a tool's reply may take up in the model's history; a whole extract can be far larger. */
const RESULT_LIMIT = 20_000;
/** What a tool's reply may take up in a stored message, where the page only shows a line of it. */
const SHOWN_LIMIT = 1_500;

export const agentAvailable = llmAvailable;

/** Whether this brand's turn is running. On `globalThis`, so a module reload in dev does not forget a turn that runs. */
const shared = globalThis as { __bbhStudioTurn?: () => { running: boolean } };
const turnOf = (shared.__bbhStudioTurn ??= perBrand(() => ({ running: false })));

/** Whether a turn of this brand is being answered right now. */
export const answering = () => turnOf().running;

const cut = (text: string, limit: number, note: string) =>
	text.length <= limit ? text : `${text.slice(0, limit)}\n\n[${note}: ${text.length - limit} more characters left out]`;

/** What the model is told about a call it made. */
async function runCall(call: ToolCall, origin: string): Promise<{ text: string; isError: boolean; forModel: string }> {
	if (call.invalid) {
		const text = `The call could not be read: ${call.invalid} Call ${call.name} again with its input as a JSON object.`;
		return { text, isError: true, forModel: text };
	}
	if (!offered(call.name)) {
		const text = `There is no tool "${call.name}" in the studio.`;
		return { text, isError: true, forModel: text };
	}
	const result = await callTool(call.name, call.input, origin);
	const forModel = [result.text, result.next].filter(Boolean).join('\n\n');
	return { text: result.text, isError: result.isError, forModel: cut(forModel, RESULT_LIMIT, 'cut short; ask for less, for example one part of a source') };
}

/** What the model hears at the start of a turn, before the person's words. */
async function opening(conversation: Conversation, text: string, spoken: boolean): Promise<Part[]> {
	const parts: Part[] = [];
	if (conversation.unreported?.length)
		parts.push({
			type: 'text',
			text: `[studio] Your last turn stopped before you saw the results of its last tool calls. They did run (even where a result above says "not run"):\n${conversation.unreported
				.map((entry) => `- ${entry.name}${entry.isError ? ' (failed)' : ''}: ${cut(entry.text, 2_000, 'cut short')}`)
				.join('\n')}`
		});
	try {
		parts.push({ type: 'text', text: standing(await whatNext()) });
	} catch {
		// Where things stand is a help, not a condition: the tools tell the model as well.
	}
	if (spoken) parts.push({ type: 'text', text: SPOKEN_NOTE });
	parts.push({ type: 'text', text });
	return parts;
}

export type TurnRequest = { text: string; spoken?: boolean; origin: string };

/**
 * Starts a turn, or answers `null` while another one runs. The turn runs to its end even if
 * nobody reads the stream any more (the person reloaded the page), so the conversation and the
 * brand never part ways; read it to the end.
 */
export function startTurn(request: TurnRequest): AsyncGenerator<ChatEvent> | null {
	const state = turnOf();
	if (state.running) return null;
	state.running = true;
	return turn(request, state);
}

async function* turn({ text, spoken = false, origin }: TurnRequest, state: { running: boolean }): AsyncGenerator<ChatEvent> {
	try {
		const conversation = await loadConversation();
		const at = () => new Date().toISOString();
		const question: ChatMessage = { role: 'user', text, at: at() };
		const reply: ChatMessage = { role: 'assistant', text: '', tools: [], at: at() };
		conversation.messages.push(question, reply);
		await saveConversation(conversation);

		let input: Parameters<typeof converse>[0]['input'] = await opening(conversation, text, spoken);
		let history: History | null = conversation.history;
		let heard = false;
		let failure: string | undefined;

		for (let round = 0; round < MAX_ROUNDS; round++) {
			let done: Extract<ConverseEvent, { type: 'done' }> | undefined;
			let first = true;
			try {
				for await (const event of converse({
					label: 'studio',
					system: SYSTEM,
					tools: TOOLS,
					history,
					input,
					effort: EFFORT,
					maxTokens: MAX_TOKENS,
					signal: AbortSignal.timeout(ROUND_TIMEOUT_MS)
				})) {
					if (event.type === 'text' && event.delta) {
						// Words of a later round start a new paragraph, so "Let me look." and the report do not run together.
						const delta = first && reply.text ? `\n\n${event.delta.replace(/^\s+/, '')}` : event.delta;
						first = false;
						reply.text += delta;
						yield { type: 'text', delta };
					} else if (event.type === 'done') done = event;
				}
			} catch (e) {
				failure = `The assistant could not answer: ${describeError(e)}.`;
				break;
			}
			if (!done) {
				failure = 'The assistant stopped without an answer.';
				break;
			}
			history = done.history;
			conversation.history = history;
			heard = true;
			// The model has seen the results now (they were this round's input).
			delete conversation.unreported;

			if (done.stop === 'refused' || done.stop === 'cut_off') {
				const note = done.stop === 'refused' ? 'I cannot help with that.' : 'My answer was cut off; ask me to go on.';
				const delta = reply.text ? `\n\n${note}` : note;
				reply.text += delta;
				yield { type: 'text', delta };
				break;
			}
			if (done.stop !== 'tool_calls' || !done.calls.length) break;

			const results: ToolResult[] = [];
			const ran: Unreported[] = [];
			for (const call of done.calls) {
				const shown: ChatTool = { name: call.name, input: call.input };
				reply.tools!.push(shown);
				yield { type: 'tool', name: call.name, input: call.input };
				const result = await runCall(call, origin);
				shown.text = cut(result.text, SHOWN_LIMIT, 'cut short');
				shown.isError = result.isError;
				yield { type: 'tool_result', name: call.name, text: shown.text, isError: result.isError };
				results.push({ id: call.id, text: result.forModel, isError: result.isError });
				ran.push({ name: call.name, text: result.text, isError: result.isError });
			}
			// Until the next round is answered, these ran without the model knowing.
			conversation.unreported = ran;
			await saveConversation(conversation);
			input = { results };

			if (round === MAX_ROUNDS - 1) {
				const note = 'I stopped here after many steps. Say "go on" and I continue.';
				const delta = reply.text ? `\n\n${note}` : note;
				reply.text += delta;
				yield { type: 'text', delta };
			}
		}

		if (failure && !heard) {
			// The model never took the words in: the page puts them back in the box to send again.
			conversation.messages.splice(conversation.messages.indexOf(question), 2);
		}
		await saveConversation(conversation);
		yield failure ? { type: 'error', message: failure } : { type: 'done' };
	} catch (e) {
		yield { type: 'error', message: `The conversation could not be saved: ${describeError(e)}.` };
	} finally {
		state.running = false;
	}
}
