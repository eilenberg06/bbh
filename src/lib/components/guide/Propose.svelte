<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { onMount } from 'svelte';
	import type { OptionStep } from '#lib/brand.ts';
	import AnchorPicker from '#lib/components/studio/steps/AnchorPicker.svelte';
	import { askFor } from '#lib/components/studio/steps/describe.ts';
	import WriteImagery from '#lib/components/studio/steps/WriteImagery.svelte';
	import WriteVoice from '#lib/components/studio/steps/WriteVoice.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * A step with nothing on the table: three options are asked for. Typography, roundness, surface
	 * and motion are suggested at once from the brand's words (no model needed), and the guide
	 * waits. Colour asks its one question first, the brand colour, then suggests around it. Voice
	 * and imagery are written: by the studio's assistant where the server has a model, by the
	 * person in a small form where it has none. Whatever was asked for once and did not arrive is
	 * not asked for again by itself; the screen then offers the button.
	 */
	let { guide, step, oncancel }: { guide: Guide; step: OptionStep; oncancel?: () => void } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	// svelte-ignore state_referenced_locally
	const written = step === 'voice' || step === 'imagery';
	// svelte-ignore state_referenced_locally
	const key = `step:${step}`;
	const name = $derived(VIEW_NAMES[step].toLowerCase());
	const running = $derived(guide.own.includes('suggest') || studio.isBusy(`propose_${step}`));
	let anchor = $state<string | undefined>(undefined);

	const run = () => guide.suggest(step === 'colors' ? { step, anchor } : { step });
	const ask = () => (draft ? guide.ask(key, askFor(step, draft)) : undefined);

	onMount(() => {
		// Opened for "other options", or already asked once: the person presses the button.
		if (oncancel || guide.hasTried(key) || step === 'colors' || !draft) return;
		if (!written) void run();
		else if (studio.state.agent) void ask();
	});
</script>

<div class="grid gap-8">
	{#if !draft}
		<Question title="This step comes once a brand is started" />
	{:else if step === 'colors'}
		<Question eyebrow="Colour" title="Which colour is the brand’s own?" why="Three palettes are built around it: close to your competitors, between, and apart from them." />
		<AnchorPicker bind:value={anchor} />
		<div class="flex flex-wrap items-center gap-3">
			<Button size="lg" disabled={running || !anchor} onclick={run} class="max-sm:w-full">
				{#if running}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Building…{:else}<Sparkles aria-hidden="true" />Show three palettes{/if}
			</Button>
			{#if oncancel}<Button variant="ghost" onclick={oncancel}>Cancel</Button>{/if}
			{#if !anchor}<span class="text-sm text-muted-foreground">Pick a brand colour first.</span>{/if}
		</div>
	{:else if written && !studio.state.agent}
		<Question
			eyebrow={VIEW_NAMES[step]}
			title={step === 'voice' ? 'How does the brand sound?' : 'What do its pictures look like?'}
			why="This is written for the brand, not picked from a set. Write it here; it becomes the decision."
		/>
		{#if step === 'voice'}
			<WriteVoice {studio} {draft} ondone={oncancel} />
		{:else}
			<WriteImagery {studio} {draft} ondone={oncancel} />
		{/if}
		{#if oncancel}<div><Button variant="ghost" onclick={oncancel}>Cancel</Button></div>{/if}
	{:else}
		<Question
			eyebrow={VIEW_NAMES[step]}
			title="Three options for the {name}"
			why={written
				? 'They are written for this brand from its strategy and values. Nothing has arrived yet.'
				: 'They are suggested from the words of your values and personality.'}
		/>
		<div class="flex flex-wrap items-center gap-3">
			<Button size="lg" disabled={running || studio.isBusy('chat')} onclick={() => (written ? ask() : run())} class="max-sm:w-full">
				{#if running}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Working…{:else}<Sparkles aria-hidden="true" />{written ? 'Write three' : 'Suggest three'}{/if}
			</Button>
			{#if oncancel}<Button variant="ghost" onclick={oncancel}>Cancel</Button>{/if}
		</div>
		{#if written}
			<details class="rounded-lg border-(length:--border-width) border-border px-4 py-3">
				<summary class="cursor-pointer text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring">Or write it yourself</summary>
				<div class="pt-4">
					{#if step === 'voice'}
						<WriteVoice {studio} {draft} ondone={oncancel} />
					{:else}
						<WriteImagery {studio} {draft} ondone={oncancel} />
					{/if}
				</div>
			</details>
		{/if}
	{/if}
</div>
