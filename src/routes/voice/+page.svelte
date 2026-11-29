<script lang="ts">
	import { createVoice } from '#lib/voice.ts';
	import type { PageProps } from './$types';

	// Its endpoints under /api/ spend model and speech credit, so they need someone signed in.
	let { data }: PageProps = $props();

	type Idea = { subject: string; pitch: string; stylised: boolean };
	type Attempt = { subject: string; drawn: boolean; clean: boolean; problems: string };
	type Option = { label: string; motion: string };
	type AnimationIdea = Option & { pitch: string };
	// `motion` is what was asked for, changes included; `error` can sit next to an older `svg`.
	type Animation = Option & { svg?: string; error?: string; building: boolean; approved: boolean };
	type Logo = {
		n: number;
		name: string;
		subject: string;
		stylised: boolean;
		svg?: string;
		error?: string;
		attempts?: Attempt[];
		animationIdeas: AnimationIdea[];
		animations: Animation[];
	};
	type Action =
		| { type: 'ideas'; ideas: Idea[] }
		| { type: 'draw'; logo: number; name: string; subject: string; stylised: boolean }
		| { type: 'animation_ideas'; logo: number; ideas: AnimationIdea[] }
		| { type: 'animate'; logo: number; options: Option[] }
		| { type: 'approve'; logo: number; label: string };

	let status = $state<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
	let voiceOn = $state(false);
	let log = $state<{ who: string; text: string }[]>([]);
	let heard = $state('');
	let input = $state('');
	let ideas = $state<Idea[]>([]);
	let logos = $state<Logo[]>([]);
	// Conversation so far, kept here and sent back unchanged each turn (the server keeps no state).
	let history: unknown;
	// App events ("logo 1 is ready") waiting to be told to the agent.
	let notes: string[] = [];
	// One turn at a time: two at once would both start from the same history and one would be lost.
	let inFlight = false;

	const voice = createVoice({
		onHeard: (text) => (heard = text),
		onTurn: (text) => turn(text),
		onError: (message) => log.push({ who: 'error', text: message })
	});

	const src = (svg: string) => 'data:image/svg+xml,' + encodeURIComponent(svg);
	const busy = () => inFlight || voice.userSpeaking();

	async function post(url: string, body: unknown, signal?: AbortSignal) {
		const response = await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal
		});
		// An error page in front of the server (a proxy, a body too large) is not JSON.
		const text = await response.text();
		let data: any;
		try {
			data = JSON.parse(text);
		} catch {
			throw new Error(`${url} answered ${response.status} ${response.statusText}`.trim());
		}
		if (!response.ok) throw new Error(data.error ?? response.statusText);
		return data;
	}

	/** One turn, spoken, typed or from the app: ask the brain, act on its tools, speak the reply. */
	async function turn(text: string, show = true) {
		if (inFlight) return;
		inFlight = true;
		voice.pause();
		heard = '';
		if (show) log.push({ who: 'you', text });
		// Pending app events travel with this turn so the agent knows what is on screen.
		const sent = notes;
		notes = [];
		const message = [...sent, text].filter(Boolean).join('\n');
		let failed = false;
		let delivered = false;
		status = 'thinking';
		// Open the speech connection while the agent thinks, so the reply starts without a wait.
		const speech = voiceOn ? voice.prepare() : undefined;
		try {
			const data = await post('/api/chat', {
				text: message,
				history,
				count: logos.length,
				ready: logos.filter((logo) => logo.svg).map((logo) => logo.n),
				built: logos.flatMap((logo) =>
					logo.animations.filter((a) => a.svg).map((a) => `${logo.n}${a.label}`)
				)
			// The server gives up on a model round after 40 s; this only guards a connection that hangs.
			}, AbortSignal.timeout(150_000));
			history = data.history;
			delivered = true;
			for (const action of data.actions as Action[]) act(action);
			if (data.reply) log.push({ who: 'agent', text: data.reply });
			if (speech && data.reply && voiceOn) {
				status = 'speaking';
				await speech.say(data.reply);
			} else speech?.cancel();
		} catch (e) {
			speech?.cancel();
			log.push({ who: 'error', text: e instanceof Error ? e.message : String(e) });
			// Keep the app events for the next turn; do not retry right away, or a dead API loops.
			if (!delivered) notes = [...sent, ...notes];
			failed = true;
		}
		voice.resume();
		inFlight = false;
		status = voiceOn ? 'listening' : 'idle';
		if (notes.length && !failed) tellAgent();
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
		else {
			const logo = logos.find((l) => l.n === action.logo);
			if (!logo?.svg) return;
			if (action.type === 'animation_ideas') logo.animationIdeas = action.ideas;
			else if (action.type === 'animate') animate(logo, action.options);
			else for (const a of logo.animations) a.approved = a.label === action.label;
		}
	}

	/** F13 (or the model, for a stylised mark) draws, the model reviews and redraws if needed. */
	async function draw({ logo: n, name, subject, stylised }: Omit<Logo, 'n' | 'animationIdeas' | 'animations'> & { logo: number }) {
		logos.push({ n, name, subject, stylised, animationIdeas: [], animations: [] });
		const logo = logos[logos.length - 1];
		try {
			const data = await post('/api/logo', { subject, name, stylised });
			const attempts: Attempt[] = data.attempts;
			logo.svg = data.svg;
			logo.attempts = attempts;
			const shown = attempts[data.shown];
			const redraws = attempts.filter((a) => a.drawn).length - 1;
			const failed = attempts.find((a) => !a.drawn);
			notify(
				`Logo ${n} is ready: ${shown.subject}.` +
					(redraws ? ` Redrawn ${redraws} time${redraws > 1 ? 's' : ''} after review.` : '') +
					(shown.clean ? '' : ` Review: ${shown.problems}.`) +
					(failed ? ` A redraw as "${failed.subject}" ${failed.problems}.` : '')
			);
		} catch (e) {
			logo.error = e instanceof Error ? e.message : String(e);
			notify(`Logo ${n} failed: ${logo.error}`);
		}
	}

	/**
	 * Builds the chosen animation options at once and reports back once, when all are done.
	 * An option that is already built gets the motion as a change on top of its current version.
	 */
	async function animate(logo: Logo, options: Option[]) {
		const jobs = options.map(async ({ label, motion }) => {
			let animation = logo.animations.find((a) => a.label === label);
			const previous = animation?.svg;
			if (animation) {
				animation.motion = previous ? `${animation.motion}; then: ${motion}` : motion;
				Object.assign(animation, { building: true, error: undefined, approved: false });
			} else {
				logo.animations.push({ label, motion, building: true, approved: false });
				animation = logo.animations[logo.animations.length - 1];
			}
			try {
				animation.svg = (await post('/api/animate', { svg: logo.svg, motion, previous })).svg;
			} catch (e) {
				animation.error = e instanceof Error ? e.message : String(e);
			}
			animation.building = false;
			return animation;
		});
		const done = await Promise.all(jobs);
		const ready = done.filter((a) => !a.error).map((a) => a.label);
		const failed = done.filter((a) => a.error).map((a) => `${a.label} failed (${a.error})`);
		notify(
			[ready.length ? `Animation ${ready.join(', ')} of logo ${logo.n} ready.` : '', ...failed]
				.filter(Boolean)
				.join(' ')
		);
	}

	async function toggleVoice() {
		if (voiceOn) {
			voice.stop();
			voiceOn = false;
			if (!inFlight) status = 'idle';
			return;
		}
		try {
			await voice.start();
			voiceOn = true;
			if (!inFlight) status = 'listening';
			// Let the agent open the conversation.
			if (!history && !inFlight) turn('Hello', false);
		} catch (e) {
			voice.stop();
			log.push({ who: 'error', text: e instanceof Error ? e.message : String(e) });
		}
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const text = input.trim();
		if (!text || inFlight) return;
		input = '';
		turn(text);
	}
</script>

<svelte:head><title>Logo generator</title></svelte:head>

<main>
	<h1>Logo generator</h1>

	{#if !data.signedIn}
		<p>The agent answers only someone signed in. <a href="/signin?next=%2Fvoice" data-sveltekit-reload>Sign in</a> first.</p>
	{/if}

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
				<li><b>{idea.subject}</b>{idea.stylised ? ' (stylised)' : ''} {idea.pitch}</li>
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
				{#if logo.animationIdeas.length}
					<p class="options">Animation options:</p>
					<ul>
						{#each logo.animationIdeas as idea}
							<li><b>{idea.label}</b> {idea.motion}: {idea.pitch}</li>
						{/each}
					</ul>
				{/if}
				<div class="animations">
					{#each logo.animations as a (a.label)}
						<div class="option" class:approved={a.approved}>
							{#if a.svg}<img src={src(a.svg)} alt="Animation {a.label} of logo {logo.n}" />{/if}
							<small>
								<b>{a.label}{a.approved ? ', final' : ''}</b>
								{a.building ? 'building…' : ''}
								{a.error ?? ''}
								<br />{a.motion}
							</small>
						</div>
					{/each}
				</div>
			{:else}
				<p>{logo.error ?? 'drawing and reviewing… (can take a minute or two)'}</p>
			{/if}
			<figcaption>
				Logo {logo.n}, {logo.stylised ? 'stylised mark designed by the model' : 'drawn by F13'}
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
	.animations {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
	}
	.option {
		width: 10rem;
		padding: 0.25rem;
		border: 2px solid transparent;
	}
	.option img {
		width: 100%;
	}
	.option.approved {
		border-color: #111;
	}
	p.options {
		min-height: 0;
		margin-bottom: 0;
	}
	.lockup span {
		font-size: 2rem;
		font-weight: 700;
		letter-spacing: -0.02em;
	}
</style>
