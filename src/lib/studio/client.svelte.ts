import type { NewSourceRequest } from './requests.ts';
import { viewFor, type ActResult, type ChatEvent, type ChatHistory, type ConfirmResult, type ShownMessage, type StudioState, type View } from '../studio.ts';
import type { Source } from '../intake.ts';
import { at } from '../at.ts';
// The one place that turns a tool's reply, written for a model, into a sentence for the person.
import { personError } from '../components/studio/shell/frame.ts';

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
	/**
	 * A short line for the person about what just happened, or nothing. Only ever words a panel chose
	 * (`act(tool, input, { notice })`); a tool's own reply is written for a model and is never put here.
	 */
	notice = $state<string | null>(null);
	/** The conversation with the studio's agent. */
	messages = $state<ShownMessage[]>([]);

	#events: EventSource | undefined;
	/** When a call of this page last brought the state back with its answer. */
	#fresh = 0;
	#refreshing: Promise<void> | undefined;
	/** A change arrived while a refresh was already on its way, so that answer may be too old. */
	#again = false;

	constructor(initial: StudioState, view?: View, messages: ShownMessage[] = []) {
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

	/**
	 * Starts listening for changes made elsewhere. Call once from the page; returns the function that
	 * stops it. While the page is hidden (a tab in the background) the stream is closed: a browser
	 * gives a site six connections over plain HTTP/1.1, every open studio tab held one for good, and
	 * with enough tabs a click's request waited in the browser and never reached the server. When the
	 * page shows again the stream opens again and the state is fetched once, for what changed meanwhile.
	 */
	listen(): () => void {
		const page = globalThis.document as Document | undefined;
		// Nobody waits for a refresh the stream asked for: one that fails (the network is away) is made up for by the next change.
		const later = () => void this.refresh().catch(() => {});
		const open = () => {
			if (this.#events) return;
			this.#events = new EventSource(at('/studio/api/events'));
			this.#events.addEventListener('change', () => {
				// The change this page just made came back with its own answer; fetching it again would repeat it.
				if (Date.now() - this.#fresh < FRESH_MS) return;
				later();
			});
		};
		const close = () => {
			this.#events?.close();
			this.#events = undefined;
		};
		const seen = () => {
			if (page?.visibilityState === 'hidden') return close();
			if (this.#events) return;
			open();
			later();
		};
		if (page?.visibilityState !== 'hidden') open();
		page?.addEventListener('visibilitychange', seen);
		return () => {
			page?.removeEventListener('visibilitychange', seen);
			close();
		};
	}

	go(view: View): void {
		this.view = view;
	}

	/**
	 * Calls a tool, as a model would: `studio.act('choose', { step: 'fonts', label: 'B' })`. The
	 * state is up to date when it returns, and the tool's reply is in the result for the panel that
	 * asked. `options.notice` is the short line to show the person, if any. A tool that refuses sets
	 * `error` to the first sentence of its reply and answers `undefined`.
	 */
	async act(tool: string, input: Record<string, unknown> = {}, options: { notice?: string } = {}): Promise<ActResult | undefined> {
		return this.#during(tool, async () => {
			// Given up on after the limit, so a request the browser never sent does not spin for ever.
			const { response, body } = await within(async (signal) => {
				const response = await fetch(at('/studio/api/act'), {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ tool, input }),
					signal
				});
				return { response, body: await response.text() };
			});
			if (!response.ok) throw new Error(body);
			const result = JSON.parse(body) as ActResult;
			this.state = result.state;
			this.#fresh = Date.now();
			if (result.isError) throw new Error(personError(result.text));
			if (options.notice) this.notice = options.notice;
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

	/**
	 * Uploads files; each becomes a source. `kind` forces one kind for all (a PNG as `logo`). Many
	 * files go in batches the server takes in one request (`batches`); what one batch could not
	 * take is said, and the other batches still go.
	 */
	async upload(files: File[] | FileList, kind?: string): Promise<Source[]> {
		return (
			(await this.#during('sources', async () => {
				const added: Source[] = [];
				const problems: string[] = [];
				for (const batch of batches([...files])) {
					const form = new FormData();
					for (const file of batch) form.append('file', file);
					if (kind) form.append('kind', kind);
					try {
						added.push(...(await this.#added(await fetch(at('/studio/api/sources'), { method: 'POST', body: form }), false)));
					} catch (e) {
						problems.push(e instanceof Error ? e.message : String(e));
					}
				}
				await this.refresh();
				if (problems.length) throw new Error(problems.join(' '));
				return added;
			})) ?? []
		);
	}

	async #added(response: Response, refresh = true): Promise<Source[]> {
		if (response.status === 413)
			throw new Error('These files are more than the server takes in one go. Add them in smaller groups, or the largest on its own.');
		if (!response.ok) throw new Error(firstSentence(await response.text()) || 'The files could not be added.');
		const { sources, rejected } = (await response.json()) as { sources: Source[]; rejected: { name: string; reason: string }[] };
		if (refresh) await this.refresh();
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
		this.messages.push({ role: 'user', text: said, at: new Date().toISOString() });
		await this.#reply(options.spoken ? { text: said, spoken: true } : { text: said });
	}

	/**
	 * Lets the assistant go on by itself after the person answered a card: no words of theirs, one
	 * turn, which may put up the next card of a plan they agreed to. Nothing happens while a reply
	 * is being written; the server refuses when no answer is waiting to be told.
	 */
	async carryOn(): Promise<void> {
		if (this.isBusy('chat')) return;
		await this.#reply({ carryOn: true });
	}

	/** One reply of the assistant, streamed into a new message at the end of the conversation. */
	async #reply(body: Record<string, unknown>): Promise<void> {
		this.messages.push({ role: 'assistant', text: '', tools: [], at: new Date().toISOString() });
		const reply = this.messages[this.messages.length - 1];
		await this.#during('chat', async () => {
			// The limit is on the answer starting; a reply that streams may take longer (a logo is drawn).
			const response = await within((signal) =>
				fetch(at('/studio/api/chat'), {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(body),
					signal
				})
			);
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
					} else if (event.type === 'confirm') {
						// Assigned first and pushed through the state's own array: `(x ??= []).push()` would push into
						// the plain array that was assigned, past the state, and the card would not appear until a reload.
						reply.confirm ??= [];
						reply.confirm.push(event.confirm);
						// Older cards for the same act are no longer open.
						for (const message of this.messages)
							for (const card of message.confirm ?? []) if (event.supersedes?.includes(card.id)) card.state = 'superseded';
					}
					else if (event.type === 'error') failed = event.message;
				}
			}
			await this.refresh();
			if (failed) throw new Error(failed);
		});
	}

	/**
	 * Loads the conversation so far (after a reload of the page). If a reply is still being written
	 * (the page was reloaded in the middle of one), it follows that reply until it is done, so the
	 * person sees it finish and cannot send into a turn that is still running.
	 */
	async loadChat(): Promise<void> {
		const history = await this.#history();
		if (!history) return;
		this.messages = history.messages;
		if (history.answering && !this.isBusy('chat')) void this.#follow();
	}

	async #history(): Promise<ChatHistory | null> {
		const response = await fetch(at('/studio/api/chat'));
		return response.ok ? ((await response.json()) as ChatHistory) : null;
	}

	/** How often a reply written elsewhere is looked at again; the server stores it after each step. */
	static FOLLOW_MS = 2_000;

	async #follow(): Promise<void> {
		await this.#during('chat', async () => {
			for (;;) {
				await new Promise((resolve) => setTimeout(resolve, Studio.FOLLOW_MS));
				const history = await this.#history();
				if (!history) continue;
				this.messages = history.messages;
				if (!history.answering) break;
			}
			await this.refresh();
		});
	}

	/**
	 * Answers a call that waits for the person ("Do it" or "No"). The server runs it as the
	 * assistant asked for it and tells the assistant at its next turn; the card shows the outcome.
	 */
	async answer(id: string, yes: boolean): Promise<ConfirmResult | undefined> {
		return this.#during(`confirm:${id}`, async () => {
			const response = await fetch(at('/studio/api/chat/confirm'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id, yes })
			});
			if (!response.ok) throw new Error((await response.text()) || 'The answer did not go through.');
			const result = (await response.json()) as ConfirmResult;
			this.state = result.state;
			this.#fresh = Date.now();
			for (const message of this.messages) {
				const card = message.confirm?.find((entry) => entry.id === id);
				if (card) Object.assign(card, result.confirm);
			}
			if (result.isError) throw new Error(personError(result.text));
			return result;
		}).then(async (result) => {
			// Yes or no, the assistant goes on by itself (the next card of an agreed plan, or a question),
			// once every card of that reply is answered: one turn that hears all the answers.
			if (result && !result.waiting) await this.carryOn();
			return result;
		});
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

/** How long after a call answered with the state a change event is taken to be that call's own. */
const FRESH_MS = 400;

/** What one upload request may carry: the server takes 40 files, and requests up to its body limit (200 MB in the image). */
const BATCH_FILES = 40;
const BATCH_BYTES = 150 * 1024 * 1024;

/** Files in groups the server takes in one request each, in the order given. */
export function batches(files: File[], most = BATCH_FILES, bytes = BATCH_BYTES): File[][] {
	const groups: File[][] = [];
	let size = 0;
	for (const file of files) {
		const last = groups.at(-1);
		if (last && last.length < most && size + file.size <= bytes) {
			last.push(file);
			size += file.size;
		} else {
			groups.push([file]);
			size = file.size;
		}
	}
	return groups;
}

/** The first sentence of a reply written for a model or a log, for a line the person reads. */
export function firstSentence(text: string, max = 220): string {
	const flat = text.replace(/\s+/g, ' ').trim();
	if (/^\s*[{[]/.test(flat)) return 'Something went wrong on the server. Try again.';
	const end = flat.search(/[.!?](\s|$)/);
	const first = end === -1 ? flat : flat.slice(0, end + 1);
	return first.length <= max ? first : `${first.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

/** How long a call may go without an answer before the page gives up on it. */
export const NO_ANSWER_MS = 6 * 60_000;

/** What the person reads when a call got no answer in that time. */
export const NO_ANSWER =
	'There was no answer. Several open tabs of this site can hold each other up: close the others or reload this page. Whatever was running goes on on the server.';

/**
 * Runs a request with a time limit: past it the request is aborted (which frees the browser's
 * connection) and the call fails with `NO_ANSWER`, so no spinner goes on without an end.
 */
export async function within<T>(work: (signal: AbortSignal) => Promise<T>, ms = NO_ANSWER_MS): Promise<T> {
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const limit = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			controller.abort();
			reject(new Error(NO_ANSWER));
		}, ms);
	});
	const doing = work(controller.signal);
	// Its own failure after the limit (the abort) is no one's concern any more.
	doing.catch(() => {});
	try {
		return await Promise.race([doing, limit]);
	} finally {
		clearTimeout(timer);
	}
}
