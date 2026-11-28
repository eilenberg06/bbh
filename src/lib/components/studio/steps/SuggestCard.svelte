<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import type { Draft, OptionStep } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import AnchorPicker from './AnchorPicker.svelte';
	import { askFor } from './describe.ts';
	import { suggest } from './suggest.ts';
	import WriteImagery from './WriteImagery.svelte';
	import WriteVoice from './WriteVoice.svelte';

	/**
	 * Getting options on the table. Fonts, roundness, surface and motion are suggested from the
	 * brand's words against the fixed sets; colours around a brand colour the person picks; voice
	 * and imagery are written, by the studio's agent or by the person in a small form. Every
	 * suggestion lands as an ordinary `propose_*` call.
	 */
	let {
		studio,
		draft,
		step,
		oncancel
	}: {
		studio: Studio;
		draft: Draft;
		step: OptionStep;
		/** Shown as "Cancel" when the card was opened to change something that is there. */
		oncancel?: () => void;
	} = $props();

	let anchor = $state<string | undefined>(undefined);
	let asking = $state(false);
	let asked = $state(false);
	// svelte-ignore state_referenced_locally
	let writing = $state(!studio.state.agent);
	const uid = $props.id();

	const written = $derived(step === 'voice' || step === 'imagery');
	const proposing = $derived(asking || studio.isBusy(`propose_${step}`));
	const decided = $derived(draft.chosen[step] !== undefined);
	const replacesReading = $derived((draft.options[step] ?? []).some((option) => option.origin?.from === 'captured'));

	const BASIS: Partial<Record<OptionStep, string>> = {
		fonts: 'Three of the thirteen font systems, matched by their moods to the keywords of your values and personality, each of a different character.',
		roundness: 'Three of the five corner steps, far enough apart to tell at a glance, led by the one your words (or your current corners) point to.',
		surface: 'All three surface styles, the one your values speak for as A.',
		motion: 'All three motion styles, the one your values speak for as A.',
		colors: 'Three palettes around your brand colour: the colour itself, a neighbour and a counterpoint, placed close to, between and apart from your competitors.'
	};

	async function run() {
		asking = true;
		try {
			const done = await suggest(studio, step === 'colors' ? { step, anchor } : { step });
			if (done) oncancel?.();
		} finally {
			asking = false;
		}
	}

	async function askAgent() {
		asked = true;
		await studio.send(askFor(step, draft));
	}
</script>

<section class="grid gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6" aria-labelledby="{uid}-title">
	<header class="flex flex-wrap items-start gap-4">
		<span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground" aria-hidden="true">
			{#if written}<PenLine class="size-5" />{:else}<Sparkles class="size-5" />{/if}
		</span>
		<div class="grid min-w-0 flex-1 gap-1">
			<h3 id="{uid}-title" class="heading text-lg">
				{#if written}{decided ? 'Write it differently' : 'Three to choose from, or your own'}{:else}{decided ? 'Other options' : 'Suggest three'}{/if}
			</h3>
			<p class="max-w-[68ch] text-sm text-pretty text-muted-foreground">
				{#if written}
					{step === 'voice' ? 'A voice' : 'An imagery style'} is written for the brand, not picked from a set.
					{studio.state.agent
						? 'The studio’s agent writes three in the conversation, or you write one yourself.'
						: 'The studio’s agent would write three, but this server has no model key, so it works by clicking only. Write it yourself below; it becomes the decision.'}
				{:else}
					{BASIS[step]}
				{/if}
			</p>
			{#if replacesReading}
				<p class="text-sm text-pretty">
					New options replace the ones on the table, the reading of your material too. To get that back, adopt the material again.
				</p>
			{/if}
		</div>
	</header>

	{#if step === 'colors'}
		<AnchorPicker bind:value={anchor} />
	{/if}

	{#if !written}
		<div class="flex flex-wrap items-center gap-2">
			<Button onclick={run} disabled={proposing || studio.isBusy() || (step === 'colors' && !anchor)}>
				{#if proposing}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Suggesting…{:else}<Sparkles aria-hidden="true" />Suggest three{/if}
			</Button>
			{#if oncancel}<Button variant="ghost" onclick={oncancel} disabled={proposing}>Cancel</Button>{/if}
			{#if step === 'colors' && !anchor}<span class="text-sm text-muted-foreground">Pick a brand colour first.</span>{/if}
		</div>
	{:else}
		<div class="flex flex-wrap items-center gap-2">
			{#if studio.state.agent}
				<Button onclick={askAgent} disabled={studio.isBusy('chat')}>
					{#if studio.isBusy('chat')}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />The agent is writing…{:else}<MessageSquare aria-hidden="true" />Ask the agent for three{/if}
				</Button>
				{#if !writing}<Button variant="outline" onclick={() => (writing = true)}><PenLine aria-hidden="true" />Write it yourself</Button>{/if}
			{/if}
			{#if oncancel}<Button variant="ghost" onclick={oncancel}>Cancel</Button>{/if}
		</div>
		{#if asked && !studio.isBusy('chat')}
			<p class="text-sm text-muted-foreground" role="status">
				The agent answered in the conversation. Its options appear here as soon as it puts them on the table.
			</p>
		{/if}
		{#if writing}
			<div class="border-t border-border pt-5">
				{#if step === 'voice'}
					<WriteVoice {studio} {draft} ondone={oncancel} />
				{:else}
					<WriteImagery {studio} {draft} ondone={oncancel} />
				{/if}
			</div>
		{/if}
	{/if}
</section>
