import type { ChatMessage } from '#lib/studio.ts';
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

export type Conversation = {
	messages: ChatMessage[];
	/** `null` before the first turn the model answered. */
	history: History | null;
	/** Told to the model at the start of the next turn, so it knows what changed. */
	unreported?: Unreported[];
};

const empty = (): Conversation => ({ messages: [], history: null });

export async function loadConversation(): Promise<Conversation> {
	try {
		const stored = await readJson<Conversation>(KEY);
		if (!stored || !Array.isArray(stored.messages)) return empty();
		return { messages: stored.messages, history: stored.history ?? null, unreported: stored.unreported };
	} catch (e) {
		// A file that cannot be read is a lost conversation, not a broken studio.
		console.error('[studio] the conversation could not be read, starting a new one:', e);
		return empty();
	}
}

export const saveConversation = (conversation: Conversation) => writeJson(KEY, conversation);

export const forgetConversation = () => remove(KEY);
