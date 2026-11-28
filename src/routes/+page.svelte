<script lang="ts">
	import { createVoice } from '#lib/voice.ts';

	type Slot = { src?: string; error?: string };
	type Row = { name: string; subject: string; gemini: Slot; f13: Slot };
	type LogoRequest = { name: string; subject: string; logo_prompt: string };

	let status = $state<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
	let voiceOn = $state(false);
	let log = $state<{ who: string; text: string }[]>([]);
	let heard = $state('');
	let input = $state('');
	let rows = $state<Row[]>([]);
	let interactionId: string | undefined;

	const voice = createVoice({
		onHeard: (text) => (heard = text),
		onTurn: (text) => turn(text),
		onError: (message) => log.push({ who: 'error', text: message })
	});

	async function post(url: string, body: unknown) {
		const response = await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		const data = await response.json();
		if (!response.ok) throw new Error(data.error ?? response.statusText);
		return data;
	}

	/** One user turn, spoken or typed: ask the brain, start any drawing, speak the reply. */
	async function turn(text: string, show = true) {
		voice.pause();
		heard = '';
		if (show) log.push({ who: 'you', text });
		status = 'thinking';
		try {
			const data = await post('/api/chat', { text, previousId: interactionId });
			interactionId = data.interactionId;
			if (data.request) draw(data.request);
			log.push({ who: 'agent', text: data.reply });
			if (voiceOn) {
				status = 'speaking';
				await voice.speak(data.reply);
			}
		} catch (e) {
			log.push({ who: 'error', text: e instanceof Error ? e.message : String(e) });
		}
		voice.resume();
		status = voiceOn ? 'listening' : 'idle';
	}

	/** Both providers run in the background; each picture shows up when it is ready. */
	function draw(request: LogoRequest) {
		rows.unshift({ name: request.name, subject: request.subject, gemini: {}, f13: {} });
		const row = rows[0];
		fill(row.gemini, 'gemini', request.logo_prompt);
		fill(row.f13, 'f13', request.subject);
	}

	async function fill(slot: Slot, provider: string, prompt: string) {
		try {
			slot.src = (await post('/api/logo', { provider, prompt })).src;
		} catch (e) {
			slot.error = e instanceof Error ? e.message : String(e);
		}
	}

	async function toggleVoice() {
		if (voiceOn) {
			voice.stop();
			voiceOn = false;
			status = 'idle';
			return;
		}
		try {
			await voice.start();
			voiceOn = true;
			status = 'listening';
			// Let the agent open the conversation.
			if (!interactionId) turn('Hello', false);
		} catch (e) {
			voice.stop();
			log.push({ who: 'error', text: e instanceof Error ? e.message : String(e) });
		}
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const text = input.trim();
		if (!text || status === 'thinking' || status === 'speaking') return;
		input = '';
		turn(text);
	}
</script>

<svelte:head><title>Logo generator</title></svelte:head>

<main>
	<h1>Logo generator</h1>

	<p>
		<button onclick={toggleVoice}>{voiceOn ? 'Stop' : 'Start talking'}</button>
		<span class="status">{status}</span>
	</p>

	<form onsubmit={submit}>
		<input bind:value={input} placeholder="…or type here" aria-label="Message" />
		<button>Send</button>
	</form>

	<ul class="log">
		{#each log as line}
			<li><b>{line.who}:</b> {line.text}</li>
		{/each}
		{#if heard}<li class="heard"><b>you:</b> {heard}…</li>{/if}
	</ul>

	{#each rows as row}
		<section>
			<figure>
				{#if row.gemini.src}
					<img src={row.gemini.src} alt="Logo concept for {row.name}" />
				{:else}
					<p>{row.gemini.error ?? 'generating…'}</p>
				{/if}
				<figcaption>Gemini concept</figcaption>
			</figure>
			<figure>
				{#if row.f13.src}
					<!-- SVG goes through <img>, never into the page as HTML, so it cannot run scripts. -->
					<div class="lockup">
						<img src={row.f13.src} alt="Vector mark: {row.subject}" />
						<span>{row.name}</span>
					</div>
				{:else}
					<p>{row.f13.error ?? 'generating… (can take a few minutes)'}</p>
				{/if}
				<figcaption>F13 vector mark: {row.subject}</figcaption>
			</figure>
		</section>
	{/each}
</main>

<style>
	main {
		max-width: 52rem;
		margin: 2rem auto;
		padding: 0 1rem;
		font-family: system-ui, sans-serif;
	}
	.status {
		margin-left: 0.5rem;
		color: #666;
	}
	form {
		display: flex;
		gap: 0.5rem;
	}
	input {
		flex: 1;
	}
	.log {
		padding-left: 1.2rem;
	}
	.heard {
		color: #666;
	}
	section {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin-top: 1.5rem;
	}
	figure {
		margin: 0;
		border: 1px solid #ccc;
		padding: 1rem;
		background: #fff;
		color: #111;
	}
	figure > img {
		width: 100%;
		display: block;
	}
	figure > p {
		min-height: 8rem;
		color: #666;
	}
	figcaption {
		margin-top: 0.5rem;
		font-size: 0.8rem;
		color: #666;
	}
	.lockup {
		display: flex;
		align-items: center;
		gap: 1rem;
		min-height: 8rem;
	}
	.lockup img {
		width: 40%;
	}
	.lockup span {
		font-size: 2rem;
		font-weight: 700;
		letter-spacing: -0.02em;
	}
</style>
