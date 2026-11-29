// Hands-free voice loop on Gradium: microphone -> speech-to-text, and text-to-speech -> speakers.
// Half-duplex: while paused (agent thinking or speaking) no audio is sent at all, so the agent
// never hears itself and no speech-to-text credits are spent (Gradium bills 2 credits per second
// of audio sent). Barge-in is deliberately not implemented.
// With `manual` it is push-to-talk instead: the microphone sends only between hold() and
// release(), and the release, not voice activity, ends the turn.

const API = 'wss://api.gradium.ai/api/speech';
const VOICE_ID = 'Bla6SbVMczYnOhfK'; // "Marlowe", en-US
const RATE = 24000; // Gradium "pcm" input is 24 kHz 16-bit mono; we ask for the same back
const VAD_HORIZON_S = 2; // which of Gradium's "will they stay silent?" predictions to read
const VAD_THRESHOLD = 0.5;
const VAD_STEPS = 3; // consecutive 80 ms steps above the threshold that end a turn
// Note: Gradium's transcript runs a few seconds behind the audio, but its voice-activity
// signal does not. So the end of a turn is decided from voice activity alone, and a "flush"
// then makes the server hand over the words it still holds.

type Handlers = {
	/** Words recognised so far in the current turn. */
	onHeard: (text: string) => void;
	/** The user finished speaking. The microphone is already paused. */
	onTurn: (text: string) => void;
	onError: (message: string) => void;
	/** Push-to-talk only: a hold was released and no words were heard. */
	onEmpty?: () => void;
};

/** One spoken reply: the audio sources queued for it, and whether it was cut off. */
type Reply = { cut: boolean; sources: Set<AudioBufferSourceNode> };

type Options = {
	/** Push-to-talk: audio is sent only between hold() and release(). */
	manual?: boolean;
	/**
	 * The language spoken into the microphone, as Gradium names it (`en`, `fr`, `de`, `es`, `pt`,
	 * or `any` to have it detected); English when left out. A function is asked each time a socket
	 * opens, for a page whose language is only known later.
	 */
	language?: string | (() => string | undefined);
};

async function token(): Promise<string> {
	const response = await fetch('/api/gradium-token');
	const body = await response.json();
	if (!response.ok) throw new Error(body.error ?? 'could not get a Gradium token');
	return body.token;
}

/** How long a speech socket may stay silent before it counts as failed. */
const TTS_WAIT = 10_000;
/** How long a released turn waits for its last words, once they were asked for, before it hands over what it has. */
const FLUSH_WAIT = 4_000;
/** The longest a released turn waits in all, a socket that has to be opened first included. */
const RELEASE_WAIT = 10_000;
/** Chunks (85 ms each) kept while a held turn waits for its socket: about 10 s. */
const HELD_CHUNKS = 120;

/** The promise, or an error with `what` once `ms` pass first (and `giveUp` to clean up). */
function within<T>(promise: Promise<T>, ms: number, what: string, giveUp: () => void): Promise<T> {
	let timer: ReturnType<typeof setTimeout>;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => (giveUp(), reject(new Error(`${what} within ${ms / 1000} s`))), ms);
	});
	return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

function toBase64(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000)
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
	const binary = atob(text);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

export function createVoice(handlers: Handlers, options: Options = {}) {
	const manual = options.manual === true;
	const language = () => (typeof options.language === 'function' ? options.language() : options.language) ?? 'en';
	let context: AudioContext | undefined;
	let microphone: MediaStream | undefined;
	let processor: ScriptProcessorNode | undefined;
	let stt: WebSocket | undefined;
	let sttReady = false;
	let running = false;
	let paused = false;

	let words: string[] = [];
	let spoke = false; // voice activity seen since the last turn
	let quietSteps = 0;
	let flushId = 0;
	let flushing = false;
	// Speech-to-text sockets in a row that did not open; after STT_TRIES it stops trying.
	let sttFailures = 0;
	const STT_TRIES = 3;

	// Push-to-talk only.
	let held = false;
	let connecting = false; // a socket is being opened for a hold
	let pending: string[] = []; // audio of a hold whose socket is not ready yet
	let flushTimer: ReturnType<typeof setTimeout> | undefined;
	let releasedAt = 0;

	async function connectStt() {
		const socket = new WebSocket(`${API}/asr?token=${await token()}`);
		stt = socket;
		sttReady = false;
		let opened = false;
		socket.onopen = () => {
			opened = true;
			sttFailures = 0;
			socket.send(
				JSON.stringify({
					type: 'setup',
					model_name: 'default',
					input_format: 'pcm',
					json_config: { language: language() }
				})
			);
		};
		socket.onmessage = (event) => {
			const message = JSON.parse(event.data);
			if (message.type === 'ready') {
				sttReady = true;
				// A hold that began before the socket was ready: its first words go first.
				for (const audio of pending.splice(0)) socket.send(JSON.stringify({ type: 'audio', audio }));
				if (manual && flushing) {
					socket.send(JSON.stringify({ type: 'flush', flush_id: flushId }));
					// Only now were the words asked for: the wait for them runs from here, not from the
					// release, or a quick tap after a long pause ends empty while the socket still opens.
					clearTimeout(flushTimer);
					const left = releasedAt + RELEASE_WAIT - Date.now();
					flushTimer = setTimeout(endHeld, Math.max(0, Math.min(FLUSH_WAIT, left)));
				}
			} else if (message.type === 'text') {
				// The transcript runs behind the audio, so a released turn's words still arrive.
				if (paused && !(manual && flushing)) return;
				words.push(message.text);
				spoke = true;
				handlers.onHeard(words.join(' '));
			} else if (message.type === 'step') {
				// With push-to-talk the release ends the turn, never a pause in the speech.
				if (manual || paused || flushing) return;
				const vad: { horizon_s: number; inactivity_prob: number }[] = message.vad ?? [];
				const quiet = vad.find((v) => v.horizon_s === VAD_HORIZON_S)?.inactivity_prob ?? 0;
				if (quiet > VAD_THRESHOLD) quietSteps++;
				else {
					quietSteps = 0;
					spoke = true;
				}
				if (spoke && quietSteps >= VAD_STEPS) {
					// Ask for the words still in the pipeline; "flushed" then marks the end of the turn.
					flushing = true;
					socket.send(JSON.stringify({ type: 'flush', flush_id: ++flushId }));
				}
			} else if (message.type === 'flushed') {
				if (manual) {
					// An answer to a turn that a new hold abandoned must not end the new one.
					const mine = message.flush_id === undefined || Number(message.flush_id) === flushId;
					if (flushing && mine) endHeld();
					return;
				}
				const text = words.join(' ').trim();
				words = [];
				spoke = false;
				quietSteps = 0;
				flushing = false;
				// No words means it was only noise: keep listening.
				if (text && !paused) {
					paused = true;
					cue();
					handlers.onTurn(text);
				}
			} else if (message.type === 'error') {
				handlers.onError(`speech-to-text: ${message.message ?? JSON.stringify(message)}`);
			}
		};
		// Sessions have a time cap; reopen for as long as we are meant to be listening.
		socket.onclose = () => {
			if (!running || stt !== socket) return;
			if (manual) {
				// Long silences are normal here, so a closed socket stays closed until the next hold.
				if (!opened) failed('the connection could not be opened');
				if (connecting) return;
				if (flushing) endHeld();
				else if (held) setTimeout(() => held && sttFailures < STT_TRIES && wake(), 1000);
				return;
			}
			flushing = false;
			if (!opened && !failed('the connection could not be opened')) return;
			setTimeout(() => {
				if (running && stt === socket) connectStt().catch((e) => failed(String(e)));
			}, 1000);
		};
	}

	/** Reports a socket that did not open; true while it is still worth trying again. */
	function failed(why: string): boolean {
		sttFailures++;
		const giveUp = sttFailures >= STT_TRIES;
		handlers.onError(`speech-to-text: ${why}${giveUp ? ` (${STT_TRIES} times in a row, so it stopped trying)` : ''}`);
		return !giveUp;
	}

	/** Push-to-talk: opens a socket for a hold when the last one has closed. */
	function wake() {
		if (!running || connecting) return;
		if (stt && stt.readyState <= WebSocket.OPEN) return;
		connecting = true;
		connectStt()
			.catch((e) => {
				failed(String(e));
				if (flushing) endHeld();
			})
			.finally(() => (connecting = false));
	}

	/** Push-to-talk: starts a turn. A turn still waiting for its last words is dropped. */
	function hold() {
		if (!manual || !running || held) return;
		clearTimeout(flushTimer);
		held = true;
		flushing = false;
		words = [];
		pending = [];
		spoke = true;
		// Each hold is a fresh try, whatever went wrong before.
		sttFailures = 0;
		paused = false;
		wake();
	}

	/** Push-to-talk: stops sending and asks for the words still in the pipeline. */
	function release() {
		if (!held) return;
		held = false;
		paused = true;
		flushing = true;
		flushId++;
		releasedAt = Date.now();
		if (sttReady && stt?.readyState === WebSocket.OPEN) {
			stt.send(JSON.stringify({ type: 'flush', flush_id: flushId }));
			flushTimer = setTimeout(endHeld, FLUSH_WAIT);
			return;
		}
		// A socket that is not ready yet sends the flush itself, after the audio it still owes, and
		// starts the shorter wait then. One that closed during the hold is opened again for it.
		flushTimer = setTimeout(endHeld, RELEASE_WAIT);
		if (sttFailures < STT_TRIES) wake();
		else endHeld();
	}

	/** Push-to-talk: gives up the turn being held or awaited, without handing anything over. */
	function drop() {
		clearTimeout(flushTimer);
		held = false;
		paused = true;
		flushing = false;
		spoke = false;
		words = [];
		pending = [];
	}

	/** Push-to-talk: hands over the released turn, and stays paused. */
	function endHeld() {
		clearTimeout(flushTimer);
		const text = words.join(' ').trim();
		words = [];
		pending = [];
		spoke = false;
		flushing = false;
		if (text) {
			cue();
			handlers.onTurn(text);
		} else handlers.onEmpty?.();
	}

	async function start() {
		// Push-to-talk listens only while held.
		if (manual) paused = true;
		microphone = await navigator.mediaDevices.getUserMedia({
			audio: { echoCancellation: true, noiseSuppression: true }
		});
		context = new AudioContext({ sampleRate: RATE });
		// ScriptProcessor is deprecated but is what Gradium's own browser recipe uses; fine for a prototype.
		processor = context.createScriptProcessor(2048, 1, 1);
		processor.onaudioprocess = (event) => {
			if (paused) return;
			const ready = sttReady && stt?.readyState === WebSocket.OPEN;
			if (!ready && !manual) return;
			const samples = event.inputBuffer.getChannelData(0);
			const pcm = new Int16Array(samples.length);
			for (let i = 0; i < samples.length; i++) {
				const s = Math.max(-1, Math.min(1, samples[i]));
				pcm[i] = s < 0 ? s * 32768 : s * 32767;
			}
			const audio = toBase64(new Uint8Array(pcm.buffer));
			if (ready) stt?.send(JSON.stringify({ type: 'audio', audio }));
			// A hold after a long silence finds the socket closed: keep its start until one is ready.
			else if (pending.length < HELD_CHUNKS) pending.push(audio);
		};
		context.createMediaStreamSource(microphone).connect(processor);
		processor.connect(context.destination);
		running = true;
		sttFailures = 0;
		await connectStt();
	}

	function stop() {
		running = false;
		paused = false;
		held = false;
		flushing = false;
		clearTimeout(flushTimer);
		pending = [];
		words = [];
		stt?.close();
		processor?.disconnect();
		microphone?.getTracks().forEach((track) => track.stop());
		context?.close();
		stt = processor = microphone = context = undefined;
	}

	/** A short soft tick when a turn is captured, so the person knows they were heard. */
	function cue() {
		const audio = context;
		if (!audio) return;
		const tone = audio.createOscillator();
		const gain = audio.createGain();
		tone.frequency.value = 880;
		gain.gain.setValueAtTime(0.08, audio.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.12);
		tone.connect(gain).connect(audio.destination);
		tone.start();
		tone.stop(audio.currentTime + 0.12);
	}

	/** Opens a text-to-speech socket and resolves once Gradium is ready for text. */
	async function openTts(): Promise<WebSocket> {
		const socket = new WebSocket(`${API}/tts?token=${await token()}`);
		const ready = new Promise<void>((resolve, reject) => {
			socket.onopen = () =>
				socket.send(
					JSON.stringify({
						type: 'setup',
						model_name: 'default',
						voice_id: VOICE_ID,
						output_format: `pcm_${RATE}`
					})
				);
			socket.onmessage = (event) => {
				const message = JSON.parse(event.data);
				if (message.type === 'ready') resolve();
				else if (message.type === 'error') reject(new Error(`text-to-speech: ${message.message}`));
			};
			socket.onerror = () => reject(new Error('text-to-speech connection failed'));
			socket.onclose = () => reject(new Error('text-to-speech closed before it was ready'));
		});
		// A socket that neither opens nor fails would hold the turn, and so the page, for ever.
		await within(ready, TTS_WAIT, 'text-to-speech did not get ready', () => socket.close());
		return socket;
	}

	/**
	 * Speaks the text on a ready socket and resolves when playback has finished. `reply` holds what
	 * is queued in the audio context, so a cancelled reply falls silent at once instead of playing
	 * out what had already arrived.
	 */
	async function play(socket: WebSocket, text: string, reply: Reply) {
		const audio = context;
		if (!audio || reply.cut) return socket.close();
		let playAt = 0;
		let heardFrom = Date.now();
		const spoken = new Promise<void>((resolve, reject) => {
			socket.onmessage = (event) => {
				heardFrom = Date.now();
				const message = JSON.parse(event.data);
				// Voice switched off mid-reply: the audio context is closed and takes no more buffers.
				if (audio.state === 'closed' || reply.cut) return resolve();
				if (message.type === 'audio') {
					const bytes = fromBase64(message.audio);
					const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
					const buffer = audio.createBuffer(1, pcm.length, RATE);
					const channel = buffer.getChannelData(0);
					for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
					const source = audio.createBufferSource();
					source.buffer = buffer;
					source.connect(audio.destination);
					// Queue each chunk right after the previous one.
					playAt = Math.max(playAt, audio.currentTime + 0.05);
					source.start(playAt);
					playAt += buffer.duration;
					reply.sources.add(source);
					source.onended = () => reply.sources.delete(source);
				} else if (message.type === 'end_of_stream') {
					resolve();
				} else if (message.type === 'error') {
					reject(new Error(`text-to-speech: ${message.message ?? JSON.stringify(message)}`));
				}
			};
			socket.onerror = () => reject(new Error('text-to-speech connection failed'));
			socket.onclose = () => resolve();
			socket.send(JSON.stringify({ type: 'text', text }));
			socket.send(JSON.stringify({ type: 'end_of_stream' }));
		});
		// Gradium sends audio steadily; a socket that goes quiet without ending must not hold the turn.
		const stalled = new Promise<void>((_, reject) => {
			const check = setInterval(() => {
				if (Date.now() - heardFrom < TTS_WAIT) return;
				clearInterval(check);
				reject(new Error('text-to-speech stopped sending audio'));
			}, 1000);
			spoken.finally(() => clearInterval(check)).catch(() => {});
		});
		try {
			await Promise.race([spoken, stalled]);
		} finally {
			socket.close();
		}
		// Wait for the queued audio to play out, plus a short tail for room echo.
		const remaining = playAt - audio.currentTime;
		if (remaining > 0 && !reply.cut) await new Promise((r) => setTimeout(r, remaining * 1000 + 300));
	}

	/**
	 * Opens the speech socket now, while the agent is still thinking, so the reply can start the
	 * moment its text arrives. Call say() with the reply, or cancel() if there is nothing to say.
	 */
	function prepare() {
		const pending = context ? openTts() : Promise.reject(new Error('voice is off'));
		pending.catch(() => {}); // a failed early open is retried in say()
		const reply: Reply = { cut: false, sources: new Set() };
		let second: WebSocket | undefined;
		return {
			async say(text: string) {
				if (!context || !text) return this.cancel();
				let socket = await pending.catch(() => undefined);
				if (reply.cut) return;
				if (socket?.readyState !== WebSocket.OPEN) socket = second = await openTts();
				await play(socket, text, reply);
			},
			/** Nothing (more) is said: the sockets close and what is playing or queued stops now. */
			cancel() {
				reply.cut = true;
				pending.then((socket) => socket.close(), () => {});
				second?.close();
				for (const source of reply.sources) {
					try {
						source.stop();
					} catch {
						// Already ended, or the audio context is closed.
					}
				}
				reply.sources.clear();
			}
		};
	}

	return {
		start,
		stop,
		prepare,
		/** Push-to-talk (no-ops otherwise): send audio from hold() until release(). */
		hold,
		release,
		/** Push-to-talk: abandons the turn being held or awaited; nothing is handed over. */
		drop,
		// With push-to-talk only hold() and release() open and close the microphone.
		pause: () => void (paused = true),
		/** True while the person has started a turn that has not ended yet. */
		userSpeaking: () => spoke,
		resume: () => {
			if (manual) return;
			paused = false;
			words = [];
			spoke = false;
			quietSteps = 0;
		}
	};
}
