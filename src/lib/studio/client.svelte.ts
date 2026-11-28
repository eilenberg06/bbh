import type { NewSourceRequest } from './requests.ts';
import {
	viewFor,
	type ActResult,
	type ChatEvent,
	type ChatHistory,
	type ChatMessage,
	type StudioState,
	type View
} from '../studio.ts';
import type { Source } from '../intake.ts';
import { at } from '../at.ts';

/**
 * The studio in the browser: one object that holds the state every panel shows and the few things
 * a panel can do. Panels get it as the prop `studio`; they read `studio.state` and call its
 * methods, and never fetch on their own. After every change the whole state is fetched again, so
 * what is on screen is what the server has (also when an MCP client changed it meanwhile).
 */
export class Studio {
	state = $state<StudioState>() as StudioState;
	/** The panel that is open. */
	view = $state<View>('collect');
	/** Names of the things in flight: a tool name while it runs, `chat` while the agent replies, `sources` while uploading. */
	busy = $state<string[]>([]);
	/** The last thing that went wrong, in words for the person. Cleared by the next thing that works. */
	error = $state<string | null>(null);
	/** What the last tool call said. */
	notice = $state<string | null>(null);
	/** The conversation with the studio's agent. */
	messages = $state<ChatMessage[]>([]);

	#events: EventSource | undefined;
	#refreshing: Promise<void> | undefined;
	/** A change arrived while a refresh was already on its way, so that answer may be too old. */
	#again = false;

	constructor(initial: StudioState, view?: View, messages: ChatMessage[] = []) {
		this.state = initial;
		this.view = view ?? viewFor(initial);
		this.messages = messages;
	}

	isBusy = (what?: string) => (what ? this.busy.includes(what) : this.busy.length > 0);

	async #during<T>(what: string, work: () => Promise<T>): Promise<T | undefined> {
		this.busy = [...this.busy, what];
		try {
			const result = await work();
			this.error = null;
			return result;
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
			return undefined;
		} finally {
			const at = this.busy.indexOf(what);
			this.busy = this.busy.filter((_, i) => i !== at);
		}
	}

	/**
	 * Fetches the state again. A call while a refresh runs does not start a second request; it makes
	 * that refresh fetch once more when it is done, because the first answer may predate the change
	 * that caused the call. Everyone waiting gets the promise of the last fetch.
	 */
	refresh(): Promise<void> {
		if (this.#refreshing) {
			this.#again = true;
			return this.#refreshing;
		}
		return (this.#refreshing = (async () => {
			try {
				do {
					this.#again = false;
					const response = await fetch(at('/studio/api/state'));
					if (response.ok) this.state = (await response.json()) as StudioState;
				} while (this.#again);
			} finally {
				this.#again = false;
				this.#refreshing = undefined;
			}
		})());
	}

	/** Starts listening for changes made elsewhere. Call once from the page; returns the function that stops it. */
	listen(): () => void {
		this.#events = new EventSource(at('/studio/api/events'));
		this.#events.addEventListener('change', () => void this.refresh());
		return () => this.#events?.close();
	}

	go(view: View): void {
		this.view = view;
	}

	/**
	 * Calls a tool, as a model would: `studio.act('choose', { step: 'fonts', label: 'B' })`. The
	 * state is up to date when it returns. A tool that refuses sets `error` and returns its result
	 * with `isError`.
	 */
	async act(tool: string, input: Record<string, unknown> = {}): Promise<ActResult | undefined> {
		return this.#during(tool, async () => {
			const response = await fetch(at('/studio/api/act'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ tool, input })
			});
			if (!response.ok) throw new Error(await response.text());
			const result = (await response.json()) as ActResult;
			this.state = result.state;
			if (result.isError) throw new Error(result.text);
			this.notice = result.text;
			return result;
		});
	}

	/** Adds a website, a social profile or a text as a source and starts reading it. */
	async addSource(source: NewSourceRequest): Promise<Source[]> {
		return (
			(await this.#during('sources', async () => {
				const response = await fetch(at('/studio/api/sources'), {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(source)
				});
				return this.#added(response);
			})) ?? []
		);
	}

	/** Uploads files; each becomes a source. `kind` forces one kind for all (a PNG as `logo`). */
	async upload(files: File[] | FileList, kind?: string): Promise<Source[]> {
		return (
			(await this.#during('sources', async () => {
				const form = new FormData();
				for (const file of files) form.append('file', file);
				if (kind) form.append('kind', kind);
				return this.#added(await fetch(at('/studio/api/sources'), { method: 'POST', body: form }));
			})) ?? []
		);
	}

	async #added(response: Response): Promise<Source[]> {
		if (!response.ok) throw new Error(await response.text());
		const { sources, rejected } = (await response.json()) as { sources: Source[]; rejected: { name: string; reason: string }[] };
		await this.refresh();
		if (rejected.length) throw new Error(rejected.map((entry) => `${entry.name}: ${entry.reason}`).join(' '));
		return sources;
	}

	async removeSource(id: string): Promise<void> {
		await this.#during('sources', async () => {
			const response = await fetch(at(`/studio/api/sources/${encodeURIComponent(id)}`), { method: 'DELETE' });
			if (!response.ok) throw new Error(await response.text());
			await this.refresh();
		});
	}

	/** Reads a source again. */
	async rereadSource(id: string): Promise<void> {
		await this.#during('sources', async () => {
			const response = await fetch(at(`/studio/api/sources/${encodeURIComponent(id)}`), { method: 'POST' });
			if (!response.ok) throw new Error(await response.text());
			await this.refresh();
		});
	}

	/**
	 * Says something to the studio's agent. The reply grows in `messages` while it is written; the
	 * tools it calls appear on the reply. Does nothing while a reply is still being written.
	 * `spoken` says the turn was heard, not typed, so the agent can answer in one short sentence.
	 */
	async send(text: string, options: { spoken?: boolean } = {}): Promise<void> {
		const said = text.trim();
		if (!said || this.isBusy('chat')) return;
		const now = () => new Date().toISOString();
		this.messages.push({ role: 'user', text: said, at: now() });
		this.messages.push({ role: 'assistant', text: '', tools: [], at: now() });
		const reply = this.messages[this.messages.length - 1];
		await this.#during('chat', async () => {
			const response = await fetch(at('/studio/api/chat'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(options.spoken ? { text: said, spoken: true } : { text: said })
			});
			if (!response.ok || !response.body) throw new Error((await response.text()) || 'The agent did not answer.');
			const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
			let pending = '';
			let failed: string | undefined;
			for (;;) {
				const { value, done } = await reader.read();
				if (done) break;
				pending += value;
				const blocks = pending.split('\n\n');
				pending = blocks.pop() ?? '';
				for (const block of blocks) {
					const data = block.split('\n').find((line) => line.startsWith('data:'))?.slice(5).trim();
					if (!data) continue;
					const event = JSON.parse(data) as ChatEvent;
					if (event.type === 'text') reply.text += event.delta;
					else if (event.type === 'tool') (reply.tools ??= []).push({ name: event.name, input: event.input });
					else if (event.type === 'tool_result') {
						const call = [...(reply.tools ?? [])].reverse().find((entry) => entry.name === event.name && entry.text === undefined);
						if (call) Object.assign(call, { text: event.text, isError: event.isError });
						void this.refresh();
					} else if (event.type === 'error') failed = event.message;
				}
			}
			await this.refresh();
			if (failed) throw new Error(failed);
		});
	}

	/** Loads the conversation so far (after a reload of the page). */
	async loadChat(): Promise<void> {
		const response = await fetch(at('/studio/api/chat'));
		if (response.ok) this.messages = ((await response.json()) as ChatHistory).messages;
	}

	/** Forgets the conversation. The brand stays as it is. */
	async clearChat(): Promise<void> {
		await this.#during('chat', async () => {
			const response = await fetch(at('/studio/api/chat'), { method: 'DELETE' });
			// The server kept the conversation, so the list stays as well: a reload would bring it back.
			if (!response.ok) throw new Error((await response.text()) || 'The conversation could not be forgotten.');
			this.messages = [];
		});
	}
}
