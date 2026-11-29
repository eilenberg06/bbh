import type { Confirmation, ShownMessage } from '#lib/studio/chat.ts';
import type { History } from '../llm/index.ts';
import { readJson, remove, writeJson } from '../store.ts';

/**
 * The studio's conversation, kept in the store so it survives a reload and a restart: the
 * messages as the page shows them, and the model's own history, which goes back to the model
 * exactly as it came (it holds the vendor's fields: thinking blocks, thought signatures).
 */

const KEY = 'studio-chat.json';

/** A tool call that ran in a turn the model never saw the end of (the turn failed after it). */
export type Unreported = { name: string; text: string; isError: boolean };

/** A message as stored: a reply that broke off keeps why, and calls waiting for the person stay with it. */
export type StoredMessage = ShownMessage;

/** A confirmation the person answered since the model last heard from the app. */
export type Answered = Pick<Confirmation, 'tool' | 'sentence' | 'state' | 'outcome'>;

export type Conversation = {
	messages: StoredMessage[];
	/** `null` before the first turn the model answered. */
	history: History | null;
	/** Told to the model at the start of the next turn, so it knows what changed. */
	unreported?: Unreported[];
	/** The person's answers to calls that waited for them, told to the model at the next turn. */
	answered?: Answered[];
};

const empty = (): Conversation => ({ messages: [], history: null });

export async function loadConversation(): Promise<Conversation> {
	try {
		const stored = await readJson<Conversation>(KEY);
		if (!stored || !Array.isArray(stored.messages)) return empty();
		return { messages: stored.messages, history: stored.history ?? null, unreported: stored.unreported, answered: stored.answered };
	} catch (e) {
		// A file that cannot be read is a lost conversation, not a broken studio.
		console.error('[studio] the conversation could not be read, starting a new one:', e);
		return empty();
	}
}

export const saveConversation = (conversation: Conversation) => writeJson(KEY, conversation);

export const forgetConversation = () => remove(KEY);

/**
 * How much of the model's history goes back each turn, in characters of its JSON (about four to a
 * token). Every turn sends the whole history again, and tool results (a source's extract, the
 * review) are large, so a long conversation would get slow and costly and, with Claude, run past
 * the context window. Over the limit, the oldest turns are left out down to `KEEP` of it, so this
 * happens seldom: each time it does, Claude's cache misses once.
 */
export const HISTORY_LIMIT = 400_000;
const KEEP = 0.5;

/**
 * Whether a message of the history is something the person said (a turn starts there), as opposed
 * to a reply or a tool's result. Claude carries tool results in user messages too; those do not count.
 */
function startsTurn(vendor: History['vendor'], message: unknown): boolean {
	const { role, content } = (message ?? {}) as { role?: string; content?: unknown };
	if (role !== 'user') return false;
	if (vendor === 'gemini' || !Array.isArray(content)) return true;
	return !content.some((block) => (block as { type?: string })?.type === 'tool_result');
}

/**
 * The history with its oldest turns left out when it is over `limit`, or the same history when it
 * is not. It is only ever cut where the person spoke, so no tool call loses its result and the
 * first message is the person's. `dropped` is how many messages went.
 */
export function trimHistory(history: History, limit = HISTORY_LIMIT): { history: History; dropped: number } {
	const sizes = history.messages.map((message) => JSON.stringify(message).length);
	let total = sizes.reduce((sum, size) => sum + size, 0);
	if (total <= limit) return { history, dropped: 0 };
	let cut = 0;
	for (let i = 0; i < history.messages.length; i++) {
		// Never cut at the last turn's start: the model needs at least what was said last.
		if (i > 0 && startsTurn(history.vendor, history.messages[i])) {
			cut = i;
			if (total <= limit * KEEP) break;
		}
		total -= sizes[i];
	}
	if (!cut) return { history, dropped: 0 };
	return { history: { ...history, messages: history.messages.slice(cut) }, dropped: cut };
}
