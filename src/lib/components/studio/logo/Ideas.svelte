<script lang="ts">
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { MAX_SUBJECT, subjectProblem } from './describe.ts';
	import { work } from './work.svelte.ts';

	/**
	 * Ideas first, drawing second. The ideas the agent put on the board, each with "Draw this"; and
	 * an idea of the person's own: a subject and whether it is a stylised mark. Nothing is drawn
	 * until a button is pressed, and each press draws one new logo.
	 */
	let { studio, name }: { studio: Studio; name: string } = $props();

	let subject = $state('');
	let stylised = $state(false);
	let problem = $state<string | null>(null);
	let started = $state('');
	let refused = $state<string | null>(null);

	const ideas = $derived(studio.state.board.ideas);
	const logos = $derived(studio.state.board.logos);
	const drawnAs = (idea: string) => logos.filter((logo) => logo.subject === idea).map((logo) => logo.n);

	async function draw({ subject, stylised }: { subject: string; stylised: boolean }) {
		refused = null;
		started = `Drawing “${subject}”. It appears below with its number; the rest of the studio stays open meanwhile.`;
		const before = logos.length;
		const ok = await work.draw(studio, { name, subject, stylised });
		started = '';
		// A refusal before anything was put on the board has no card to say it on.
		if (!ok && studio.state.board.logos.length === before) refused = studio.error ?? 'The drawing could not be started.';
	}

	async function drawOwn(event: SubmitEvent) {
		event.preventDefault();
		problem = subjectProblem(subject) ?? null;
		if (problem) return;
		const what = { subject: subject.trim(), stylised };
		subject = '';
		stylised = false;
		await draw(what);
	}
</script>

<section class="grid min-w-0 gap-4" aria-labelledby="logo-ideas-heading">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h3 id="logo-ideas-heading" class="eyebrow text-muted-foreground">Ideas</h3>
		<p class="text-xs text-muted-foreground">Only the idea you pick is drawn. A drawing takes seconds to a few minutes.</p>
	</div>

	{#if ideas.length}
		<ol class="grid grid-cols-1 gap-3 md:grid-cols-3">
			{#each ideas as idea, i (i)}
				{@const drawn = drawnAs(idea.subject)}
				{@const drawing = work.isDrawing(idea.subject)}
				<li class="flex min-w-0 flex-col gap-3 rounded-lg border-(length:--border-width) border-border bg-card p-4 text-card-foreground">
					<div class="flex items-center gap-2">
						<span class="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">{i + 1}</span>
						{#if idea.stylised}
							<span class="rounded-full border-(length:--border-width) border-border px-2 py-0.5 text-xs">Stylised mark</span>
						{:else}
							<span class="rounded-full border-(length:--border-width) border-border px-2 py-0.5 text-xs">Drawing</span>
						{/if}
					</div>
					<p class="font-medium break-words">{idea.subject}</p>
					{#if idea.pitch}<p class="text-sm text-muted-foreground">{idea.pitch}</p>{/if}
					<div class="mt-auto flex flex-wrap items-center gap-2">
						<Button size="sm" variant={drawn.length ? 'outline' : 'default'} disabled={drawing} onclick={() => draw(idea)}>
							{#if drawing}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Drawing…{:else}{drawn.length
									? 'Draw again'
									: 'Draw this'}{/if}
						</Button>
						{#if drawn.length}
							<span class="text-xs text-muted-foreground">Drawn as logo {drawn.join(', ')}</span>
						{/if}
					</div>
				</li>
			{/each}
		</ol>
	{:else}
		<div class="flex gap-3 rounded-lg border-(length:--border-width) border-dashed border-border p-4 text-sm text-muted-foreground">
			<Lightbulb class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
			<p>
				{#if studio.state.agent}
					No ideas yet. Ask the studio’s agent in the conversation for three logo ideas, or write one of your own below.
				{:else}
					No ideas yet. They come from the studio’s agent, and this server has no model connected, so write an idea of
					your own below: one thing to draw.
				{/if}
			</p>
		</div>
	{/if}

	<form
		class="grid min-w-0 gap-3 rounded-lg border-(length:--border-width) border-border bg-card p-4 text-card-foreground"
		onsubmit={drawOwn}
		aria-labelledby="own-idea-heading"
	>
		<h4 id="own-idea-heading" class="flex items-center gap-2 text-sm font-medium">
			<Pencil class="size-4 text-muted-foreground" aria-hidden="true" />An idea of your own
		</h4>
		<div class="grid gap-1.5">
			<Label for="logo-subject">What to draw</Label>
			<Input
				id="logo-subject"
				bind:value={subject}
				maxlength={MAX_SUBJECT + 20}
				placeholder={ideas[0] ? `For example: ${ideas[0].subject}` : 'One thing, its colour and the view'}
				aria-invalid={problem ? 'true' : undefined}
				aria-describedby="logo-subject-help"
				oninput={() => (problem = null)}
			/>
			<p id="logo-subject-help" class={['text-xs', problem ? 'text-destructive' : 'text-muted-foreground']}>
				{problem ?? 'One real thing with its colour and view, in a few words. No text, and not the word “logo”.'}
			</p>
		</div>
		<label class="flex items-start gap-2 text-sm">
			<input type="checkbox" bind:checked={stylised} class="mt-0.5 size-4 shrink-0 accent-primary" />
			<span>
				A stylised mark
				<span class="block text-xs text-muted-foreground">
					A flat geometric mark a designer model draws in the brand’s colours, instead of a drawing of the real thing.
					{#if !studio.state.agent}This server has no model connected, so a stylised mark will most likely fail; a
						drawing works.{/if}
				</span>
			</span>
		</label>
		<div class="flex flex-wrap items-center gap-3">
			<Button type="submit" class="max-sm:w-full">Draw it</Button>
			<p class="text-xs text-muted-foreground empty:hidden" role="status">{started}</p>
			{#if refused}<p class="text-xs text-destructive" role="alert">{refused}</p>{/if}
		</div>
	</form>
</section>
