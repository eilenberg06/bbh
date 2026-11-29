import { microphoneBlocked, speechProblem } from '#lib/components/studio/chat/speech.svelte.ts';
import { spoken } from '#lib/components/studio/chat/text.ts';
import { toolLine } from '#lib/components/studio/chat/tool-lines.ts';
import { personError } from '#lib/components/studio/shell/frame.ts';
import type { Confirmation, ShownMessage } from '#lib/studio.ts';
import { createVoice } from '#lib/voice.ts';
import type { Guide } from './guide.svelte.ts';
import { screenLine } from './screen-line.ts';

/**
 * Talking to the studio's assistant from the guide, by holding a button. While it is held the
 * microphone's audio is sent; letting go hands the words to the assistant as a turn of the stored
 * conversation, with a line in front that says which screen the person is looking at, so "the
 * second one" means something. The reply's first sentence is spoken and shown. An act the
 * assistant may not do by itself comes back as a card, as in the studio's chat, and the person
 * answers it here. Nothing is sent, and nothing billed, unless the button is held.
 */

export type TalkStatus = 'off' | 'starting' | 'ready' | 'listening' | 'thinking' | 'speaking';

/** Remembers for the browser session that this server has no speech, so the button stays away. */
const NO_SPEECH = 'guide:no-speech';
/** How long a sentence that explains why the button goes away stays on the page. */
const FAREWELL = 8_000;
/** How long the words may take to arrive once the button is let go, before the turn is given up. */
const WORDS_WAIT = 12_000;
/** How long words wait for a reply that is still being written before they are given up. */
const BUSY_WAIT = 90_000;
/** What a server without speech leaves the person with, here where nothing is typed. */
const WITHOUT_SPEECH = 'The guide works by clicking as before.';

/**
 * The brand's language as Gradium's speech-to-text names it. It knows English, French, German,
 * Spanish and Portuguese; for another language of ours (Italian, Dutch) it is asked to detect
 * the language itself, because told "English" it would write the words down as English ones.
 */
export function heardLanguage(language: string | undefined): string {
	const tag = language?.trim().toLowerCase().split(/[-_]/)[0];
	if (!tag) return 'en';
	if (['en', 'de', 'fr', 'es', 'pt'].includes(tag)) return tag;
	return ['it', 'nl'].includes(tag) ? 'any' : 'en';
}

/** Whether an earlier try in this browser session found the server without speech. */
export function speechKnownMissing(): boolean {
	try {
		return sessionStorage.getItem(NO_SPEECH) === '1';
	} catch {
		return false;
	}
}

export class Talk {
	status = $state<TalkStatus>('off');
	/** The words heard so far while the button is held. */
	heard = $state('');
	/** The sentence of the last reply, as it was spoken. */
	said = $state<string | null>(null);
	problem = $state<string | null>(null);
	/** Speech is not there on this server: the button goes away for the session. */
	gone = $state(false);
	/** The reply the cards belong to; read live, so a card answered elsewhere updates here too. */
	message = $state<ShownMessage | null>(null);

	#guide: Guide;
	#voice: ReturnType<typeof createVoice> | undefined;
	/** The person is holding the button (or the key) right now. */
	#held = false;
	/** Counts turns and stops, so a reply that comes back late is neither spoken nor shown. */
	#session = 0;
	/** The reply being prepared or spoken, so a new press can cut it off. */
	#speech: { cancel(): void } | undefined;
	#waiting: ReturnType<typeof setTimeout> | undefined;
	/** A turn is being held or its words are still on their way. */
	#hearing = false;
	/** Words kept while another reply of the conversation is written, with the screen they were said on. */
	#queued: { text: string; until: number } | null = null;
	#watch: ReturnType<typeof setInterval> | undefined;

	constructor(guide: Guide) {
		this.#guide = guide;
	}

	/** The cards of the last reply that still wait for the person. */
	get cards(): Confirmation[] {
		return (this.message?.confirm ?? []).filter((card) => card.state === 'waiting');
	}

	#make(): ReturnType<typeof createVoice> {
		return (this.#voice ??= createVoice(
			{
				onHeard: (text) => {
					if (this.status === 'listening') this.heard = text;
				},
				onTurn: (text) => void this.#turn(text),
				onEmpty: () => this.#nothing(),
				onError: (message) => {
					this.problem = speechProblem(new Error(message), WITHOUT_SPEECH);
					// Nothing is being heard any more: the button must not go on looking as if it listened.
					if (this.#hearing) this.#giveUp();
				}
			},
			// Asked at every socket: a brand from an idea has its language only once it is started.
			{ manual: true, language: () => heardLanguage(this.#guide.studio.state.draft?.language) }
		));
	}

	/**
	 * The button goes down. The first time, this is the gesture that asks the browser for the
	 * microphone; if that takes a moment and the person is still holding when it is there, listening
	 * begins then. A reply that is being spoken is cut off. Ignored while the assistant thinks,
	 * unless it is only words waiting for their turn: those can be said again, differently.
	 */
	async down(): Promise<void> {
		if (this.#held || this.gone) return;
		this.#held = true;
		const waiting = this.status === 'thinking' && this.#queued !== null && !this.#hearing;
		if ((this.status === 'thinking' && !waiting) || this.status === 'starting') return;
		if (this.status === 'speaking') {
			this.#session++;
			this.#speech?.cancel();
			this.#speech = undefined;
			this.status = 'ready';
		}
		if (this.status === 'off' && !(await this.#start())) return;
		// Let go, or turned off, while the microphone was being opened: nothing to hear.
		if (!this.#held || (this.status !== 'ready' && !waiting)) return;
		this.problem = null;
		this.said = null;
		this.heard = '';
		this.status = 'listening';
		this.#hearing = true;
		this.#voice?.hold();
	}

	/** The button comes up: what was said is handed over. */
	up(): void {
		if (!this.#held) return;
		this.#held = false;
		if (this.status !== 'listening') return;
		this.status = 'thinking';
		this.#voice?.release();
		// The words follow the audio by a moment; if they never come, the button must not stay dead.
		const session = this.#session;
		clearTimeout(this.#waiting);
		this.#waiting = setTimeout(() => {
			if (session === this.#session && this.#hearing) this.#nothing();
		}, WORDS_WAIT);
	}

	stop(): void {
		this.#session++;
		this.#held = false;
		this.#hearing = false;
		this.#unqueue();
		clearTimeout(this.#waiting);
		this.#speech?.cancel();
		this.#speech = undefined;
		this.#voice?.stop();
		this.status = 'off';
		this.heard = '';
	}

	/** Takes what was said off the page (a new screen), unless it still waits for an answer. */
	forget(): void {
		if (this.status === 'thinking' || this.status === 'speaking' || this.cards.length) return;
		this.said = null;
		this.problem = null;
	}

	async answer(card: Confirmation, yes: boolean): Promise<void> {
		const studio = this.#guide.studio;
		this.said = null;
		const result = await studio.answer(card.id, yes);
		if (!result && studio.error) {
			this.problem = personError(studio.error);
			studio.error = null;
		}
	}

	async #start(): Promise<boolean> {
		const blocked = microphoneBlocked();
		if (blocked) {
			this.problem = blocked;
			this.#held = false;
			return false;
		}
		this.problem = null;
		this.status = 'starting';
		const session = ++this.#session;
		const voice = this.#make();
		try {
			await voice.start();
			if (session !== this.#session) return false;
			this.status = 'ready';
			return true;
		} catch (e) {
			voice.stop();
			if (session !== this.#session) return false;
			this.status = 'off';
			this.#held = false;
			this.problem = speechProblem(e, WITHOUT_SPEECH);
			// No Gradium key on this server: say so once, then the button goes away.
			if (e instanceof Error && /no Gradium key/i.test(e.message)) {
				try {
					sessionStorage.setItem(NO_SPEECH, '1');
				} catch {
					// Without storage it is found out again on the next page.
				}
				setTimeout(() => (this.gone = true), FAREWELL);
			}
			return false;
		}
	}

	/** The button was held and nothing was heard. */
	#nothing(): void {
		clearTimeout(this.#waiting);
		if (this.status !== 'thinking' && this.status !== 'listening') return;
		this.#hearing = false;
		this.heard = '';
		// Words from before may still wait for their turn; they go on waiting.
		if (this.#queued) return void (this.status = 'thinking');
		this.status = 'ready';
		this.said = 'Nothing was heard. Hold the button while you speak.';
		this.#again();
	}

	/** Speech failed while a turn was held or awaited: the turn is over, whatever the finger does. */
	#giveUp(): void {
		clearTimeout(this.#waiting);
		this.#hearing = false;
		this.#held = false;
		this.#voice?.drop();
		this.heard = '';
		this.status = this.#queued ? 'thinking' : 'ready';
	}

	/**
	 * Keeps the words until the reply that is being written has ended, then sends them. One turn
	 * waits at most: a newer one takes its place.
	 */
	#queue(text: string): void {
		this.#queued = { text, until: Date.now() + BUSY_WAIT };
		this.status = 'thinking';
		this.#watch ??= setInterval(() => {
			const queued = this.#queued;
			if (!queued) return this.#unqueue();
			// While the person says it again, the old words wait for the new ones to replace them.
			if (this.#hearing) return;
			if (!this.#guide.studio.isBusy('chat')) {
				this.#unqueue();
				void this.#send(queued.text);
			} else if (Date.now() > queued.until) {
				this.#unqueue();
				this.status = 'ready';
				this.said = 'The assistant is still busy with its last answer, so this was not sent. Say it again in a moment.';
				this.#again();
			}
		}, 250);
	}

	#unqueue(): void {
		clearInterval(this.#watch);
		this.#watch = undefined;
		this.#queued = null;
	}

	/** Pressed again while the assistant thought or spoke, and still held: that is the next turn. */
	#again(): void {
		if (!this.#held) return;
		this.#held = false;
		void this.down();
	}

	async #turn(words: string): Promise<void> {
		clearTimeout(this.#waiting);
		if (!words.trim()) return this.#nothing();
		this.#hearing = false;
		this.heard = '';
		this.#unqueue();
		// The screen is named now: by the time the words are sent, another may be open.
		const text = `${screenLine(this.#guide.shown, this.#guide.studio.state)}\n${words}`;
		// A reply of the conversation is still being written (asked for on the screen, or in another
		// view): the words wait for it to end.
		if (this.#guide.studio.isBusy('chat')) this.#queue(text);
		else await this.#send(text);
	}

	async #send(text: string): Promise<void> {
		const studio = this.#guide.studio;
		const session = this.#session;
		this.status = 'thinking';
		// The speech socket opens while the assistant thinks, so the answer starts without a wait.
		const speech = this.#voice?.prepare();
		this.#speech = speech;
		let answer = '';
		try {
			const at = studio.messages.length;
			studio.error = null;
			await studio.send(text, { spoken: true });
			if (session !== this.#session) return speech?.cancel();
			const reply = studio.messages[at + 1];
			if (studio.error) {
				this.problem = personError(studio.error);
				studio.error = null;
			} else if (reply?.role === 'assistant') {
				this.message = reply;
				const known = { sources: studio.state.sources, findings: studio.state.findings };
				const last = reply.tools?.at(-1);
				// A card's own sentence is what there is to say: the act waits for the person's click.
				answer = this.cards[0]?.sentence ?? (spoken(reply.text) || (last ? `${toolLine(last, known).text}.` : ''));
			}
			this.said = answer || null;
			if (answer && speech) {
				this.status = 'speaking';
				await speech.say(answer);
			} else speech?.cancel();
		} catch (e) {
			speech?.cancel();
			if (session === this.#session) this.problem = speechProblem(e, WITHOUT_SPEECH);
		}
		if (session !== this.#session) return;
		this.#speech = undefined;
		this.status = 'ready';
		this.#again();
	}
}
