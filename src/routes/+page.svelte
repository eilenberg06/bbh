<script lang="ts">
	import { createVoice } from '#lib/voice.ts';

	type Idea = { subject: string; pitch: string };
	type Attempt = { subject: string; clean: boolean; problems: string };
	type Animation = { motion: string; svg?: string; error?: string };
	type Logo = {
		n: number;
		name: string;
		subject: string;
		svg?: string;
		error?: string;
		attempts?: Attempt[];
		animation?: Animation;
	};
	type Action =
		| { type: 'ideas'; ideas: Idea[] }
		| { type: 'draw'; logo: number; name: string; subject: string }
		| { type: 'animate'; logo: number; motion: string };

	let status = $state<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
	let voiceOn = $state(false);
	let log = $state<{ who: string; text: string }[]>([]);
	let heard = $state('');
	let input = $state('');
	let ideas = $state<Idea[]>([]);
	let logos = $state<Logo[]>([]);
	// Conversation so far, kept here and sent back unchanged each turn (the server keeps no state).
	let history: unknown[] | undefined;
	// App events ("logo 1 is ready") waiting to be told to the agent.
	let notes: string[] = [];

	const voice = createVoice({
		onHeard: (text) => (heard = text),
		onTurn: (text) => turn(text),
		onError: (message) => log.push({ who: 'error', text: message })
	});

	const src = (svg: string) => 'data:image/svg+xml,' + encodeURIComponent(svg);
	const busy = () => status === 'thinking' || status === 'speaking' || voice.userSpeaking();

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

	/** One turn, spoken, typed or from the app: ask the brain, act on its tools, speak the reply. */
	async function turn(text: string, show = true) {
		voice.pause();
		heard = '';
		if (show) log.push({ who: 'you', text });
		// Pending app events travel with this turn so the agent knows what is on screen.
		const message = [...notes, text].filter(Boolean).join('\n');
		notes = [];
		status = 'thinking';
		try {
			const data = await post('/api/chat', {
				text: message,
				history,
				count: logos.length,
				ready: logos.filter((logo) => logo.svg).map((logo) => logo.n)
			});
			history = data.history;
			for (const action of data.actions as Action[]) act(action);
			if (data.reply) {
				log.push({ who: 'agent', text: data.reply });
				if (voiceOn) {
					status = 'speaking';
					await voice.speak(data.reply);
				}
			}
		} catch (e) {
			log.push({ who: 'error', text: e instanceof Error ? e.message : String(e) });
		}
		voice.resume();
		status = voiceOn ? 'listening' : 'idle';
		if (notes.length) tellAgent();
	}

	/** Report an app event to the agent now if nobody is talking, otherwise with the next turn. */
	function notify(note: string) {
		log.push({ who: 'app', text: note });
		notes.push(`[screen] ${note}`);
		tellAgent();
	}

	function tellAgent() {
		if (!busy()) turn('', false);
	}

	function act(action: Action) {
		if (action.type === 'ideas') ideas = action.ideas;
		else if (action.type === 'draw') draw(action);
		else if (action.type === 'animate') animate(action.logo, action.motion);
	}

	/** F13 draws, Claude reviews and redraws if needed; the logo shows up when it is ready. */
	async function draw({ logo: n, name, subject }: { logo: number; name: string; subject: string }) {
		logos.push({ n, name, subject });
		const logo = logos[logos.length - 1];
		try {
			const data = await post('/api/logo', { subject });
			logo.svg = data.svg;
			logo.attempts = data.attempts;
			const last: Attempt = data.attempts.at(-1);
			const redraws = data.attempts.length - 1;
			notify(
				`Logo ${n} is ready: ${last.subject}.` +
					(redraws ? ` Redrawn ${redraws} time${redraws > 1 ? 's' : ''} after review.` : '') +
					(last.clean ? '' : ` The reviewer still sees: ${last.problems}.`)
			);
		} catch (e) {
			logo.error = e instanceof Error ? e.message : String(e);
			notify(`Logo ${n} failed: ${logo.error}`);
		}
	}

	async function animate(n: number, motion: string) {
		const logo = logos.find((l) => l.n === n);
		if (!logo?.svg) return;
		logo.animation = { motion };
		const animation = logo.animation;
		try {
			animation.svg = (await post('/api/animate', { svg: logo.svg, motion })).svg;
			notify(`The animation of logo ${n} is ready.`);
		} catch (e) {
			animation.error = e instanceof Error ? e.message : String(e);
			notify(`The animation of logo ${n} failed: ${animation.error}`);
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
			if (!history) turn('Hello', false);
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
			<li class={line.who}><b>{line.who}:</b> {line.text}</li>
		{/each}
		{#if heard}<li class="heard"><b>you:</b> {heard}…</li>{/if}
	</ul>

	{#if ideas.length}
		<h2>Ideas</h2>
		<ol>
			{#each ideas as idea}
				<li><b>{idea.subject}</b> {idea.pitch}</li>
			{/each}
		</ol>
	{/if}

	{#each logos.toReversed() as logo (logo.n)}
		<figure>
			{#if logo.svg}
				<!-- SVG goes through <img>, never into the page as HTML, so it cannot run scripts. -->
				<div class="lockup">
					<img src={src(logo.svg)} alt="Logo {logo.n}: {logo.subject}" />
					<span>{logo.name}</span>
				</div>
				{#if logo.animation}
					<div class="lockup">
						{#if logo.animation.svg}
							<img src={src(logo.animation.svg)} alt="Animated logo {logo.n}" />
							<span>{logo.name}</span>
						{:else}
							<p>{logo.animation.error ?? `animating: ${logo.animation.motion}…`}</p>
						{/if}
					</div>
				{/if}
			{:else}
				<p>{logo.error ?? 'drawing and reviewing… (can take a minute or two)'}</p>
			{/if}
			<figcaption>
				Logo {logo.n}
				{#each logo.attempts ?? [{ subject: logo.subject }] as attempt, i}
					<br />Drawing {i + 1}, "{attempt.subject}":
					{'clean' in attempt ? (attempt.clean ? 'passed review' : attempt.problems) : 'in progress'}
				{/each}
			</figcaption>
		</figure>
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
	.heard,
	.app {
		color: #666;
	}
	figure {
		margin: 1.5rem 0 0;
		border: 1px solid #ccc;
		padding: 1rem;
		background: #fff;
		color: #111;
	}
	figure p {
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
		width: 12rem;
	}
	.lockup span {
		font-size: 2rem;
		font-weight: 700;
		letter-spacing: -0.02em;
	}
</style>
