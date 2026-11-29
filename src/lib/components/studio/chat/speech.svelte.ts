import { createVoice } from '#lib/voice.ts';

/**
 * Speaking instead of typing, for the studio's conversation. It wraps the voice page's microphone
 * and speech code (`#lib/voice.ts`, Gradium over WebSockets) the same way that page does:
 * hands-free and half-duplex. Once the person stops speaking the microphone is paused, the turn
 * goes to the assistant, the reply is spoken, and only then does it listen again, so it never
 * hears itself and no audio is sent (or billed) while it thinks or speaks.
 */

export type SpeechStatus = 'off' | 'starting' | 'listening' | 'thinking' | 'speaking';

/**
 * Hands one turn on and resolves with what to say back ('' for nothing). `spoken` is true when the
 * words came from the microphone, so the assistant knows they were heard, not typed.
 */
export type Reply = (text: string, spoken: boolean) => Promise<string>;

/** Why the microphone cannot be used here, before trying, or `null` if it may work. */
export function microphoneBlocked(): string | null {
	if (typeof window === 'undefined') return 'Speaking works in the browser only.';
	if (!window.isSecureContext)
		return 'The browser only allows the microphone on a secure address (https, or localhost on this machine).';
	if (!navigator.mediaDevices?.getUserMedia) return 'This browser does not offer a microphone to pages.';
	if (typeof WebSocket === 'undefined' || typeof AudioContext === 'undefined') return 'This browser cannot play or send audio.';
	return null;
}

/**
 * An error from the browser or from Gradium, in words for the person. `without` ends the sentence
 * about a server with no speech: what still works there (the guide has no typing to point to).
 */
export function speechProblem(error: unknown, without = 'Typing works as before.'): string {
	const name = error instanceof DOMException || error instanceof Error ? error.name : '';
	const message = error instanceof Error ? error.message : String(error);
	if (name === 'NotAllowedError' || name === 'SecurityError')
		return 'The microphone is blocked for this page. Allow it in the browser (the icon in the address bar) and try again.';
	if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found. Plug one in, or type instead.';
	if (name === 'NotReadableError') return 'The microphone is in use by another app. Close it there, or type instead.';
	if (/gradium|token/i.test(message) && /\b(40[13]|5\d\d)\b|key/i.test(message))
		return `Speech is not set up on this server: it needs a Gradium key (GRADIUM_API_KEY). ${without}`;
	if (/text-to-speech/.test(message)) return `The reply could not be spoken (${message.replace(/^text-to-speech:\s*/, '')}). It is on screen.`;
	if (/speech-to-text/.test(message)) return `Listening stopped working (${message.replace(/^speech-to-text:\s*/, '')}).`;
	return `Speaking did not work: ${message}`;
}

export class Speech {
	status = $state<SpeechStatus>('off');
	/** The words heard so far in the turn the person is speaking. */
	heard = $state('');
	problem = $state<string | null>(null);

	#voice: ReturnType<typeof createVoice>;
	#reply: Reply;
	/** Stops a reply that comes back after the person turned speaking off from being spoken. */
	#session = 0;

	constructor(reply: Reply) {
		this.#reply = reply;
		this.#voice = createVoice({
			onHeard: (text) => (this.heard = text),
			onTurn: (text) => void this.#turn(text, true),
			onError: (message) => {
				this.problem = speechProblem(new Error(message));
			}
		});
	}

	get on(): boolean {
		return this.status !== 'off';
	}

	async start(): Promise<void> {
		if (this.on) return;
		const blocked = microphoneBlocked();
		if (blocked) {
			this.problem = blocked;
			return;
		}
		this.problem = null;
		this.status = 'starting';
		const session = ++this.#session;
		try {
			await this.#voice.start();
			if (session !== this.#session) return;
			this.status = 'listening';
		} catch (e) {
			this.#voice.stop();
			if (session !== this.#session) return;
			this.status = 'off';
			this.problem = speechProblem(e);
		}
	}

	stop(): void {
		this.#session++;
		this.#voice.stop();
		this.status = 'off';
		this.heard = '';
	}

	toggle(): Promise<void> | void {
		return this.on ? this.stop() : this.start();
	}

	/**
	 * A turn that did not come from the microphone (typed, or a suggested reply) while speaking is
	 * on: the microphone pauses for it and the reply is spoken, as for a spoken turn.
	 */
	async typed(text: string): Promise<void> {
		if (!this.on) {
			await this.#reply(text, false);
			return;
		}
		this.#voice.pause();
		await this.#turn(text, false);
	}

	async #turn(text: string, spoken: boolean): Promise<void> {
		const session = this.#session;
		this.heard = '';
		this.status = 'thinking';
		// The speech socket opens while the assistant thinks, so the answer starts without a wait.
		const speech = this.#voice.prepare();
		try {
			const answer = await this.#reply(text, spoken);
			if (session !== this.#session) return speech.cancel();
			if (answer) {
				this.status = 'speaking';
				await speech.say(answer);
			} else speech.cancel();
		} catch (e) {
			speech.cancel();
			if (session === this.#session) this.problem = speechProblem(e);
		}
		if (session !== this.#session) return;
		this.#voice.resume();
		this.status = 'listening';
	}
}
