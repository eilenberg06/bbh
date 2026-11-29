import type { ChatMessage, ChatEvent as BaseChatEvent, ChatHistory as BaseChatHistory, StudioState } from '../studio.ts';

/**
 * The parts of the studio's conversation that `src/lib/studio.ts` does not have yet, shared by the
 * server (`server/studio/`) and the page: a tool call the assistant may not run on its own and
 * that waits for the person's click, a reply that broke off, and whether a reply is being written.
 * They belong in `studio.ts` beside `ChatMessage` and `ChatEvent`; until they move, both sides
 * import them from here.
 */

/** A tool call that waits for the person: shown in the chat with "Do it" and "No". */
export type Confirmation = {
	/** Unique in the conversation. */
	id: string;
	tool: string;
	input: Record<string, unknown>;
	/** What will happen, in one plain sentence. */
	sentence: string;
	state: 'waiting' | 'done' | 'failed' | 'declined';
	/** What the tool said once the person clicked "Do it". */
	outcome?: string;
};

/** A message as the page shows it and the server stores it. */
export type ShownMessage = ChatMessage & {
	/** Why the reply broke off, if it did after some of it was written. */
	failed?: string;
	/** Tool calls of this reply that wait for (or got) the person's answer. */
	confirm?: Confirmation[];
};

/** A `ChatEvent`, plus the request to confirm a call. */
export type ChatEvent = BaseChatEvent | { type: 'confirm'; confirm: Confirmation };

/** `GET /studio/api/chat`: `answering` is true while a reply is still being written (after a reload, say). */
export type ChatHistory = Omit<BaseChatHistory, 'messages'> & { messages: ShownMessage[]; answering: boolean };

/** `POST /studio/api/chat/confirm` with `{ id, yes }` answers this. */
export type ConfirmResult = { confirm: Confirmation; isError: boolean; text: string; state: StudioState };
