<script lang="ts">
	import type { Draft } from '#lib/brand.ts';
	import CopyButton from '../CopyButton.svelte';
	import { ASPECTS, imagePrompt, type Aspect } from './media.ts';

	/**
	 * The prompt for an image model, ready to paste. The format is a choice, because the same
	 * picture is asked for as a square post, a portrait story or a wide banner.
	 */
	let { draft }: { draft: Draft } = $props();

	let aspect = $state<Aspect | ''>('');
	const prompt = $derived(imagePrompt(draft, aspect || undefined) ?? '');
</script>

<div class="flex min-w-0 flex-col gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
	<div class="flex items-start justify-between gap-3">
		<div>
			<p class="eyebrow text-muted-foreground">For an image model</p>
			<h3 class="heading mt-1 text-xl">The prompt</h3>
		</div>
		<CopyButton text={prompt} label="Copy prompt" />
	</div>
	<p class="font-mono text-[13px]/6 wrap-anywhere">{prompt}</p>
	<div class="no-print flex flex-wrap items-center gap-1.5" role="group" aria-label="Format">
		<span class="me-1 text-xs text-muted-foreground">Format</span>
		{#each ['', ...ASPECTS] as const as value (value)}
			<button
				type="button"
				aria-pressed={aspect === value}
				class={[
					'h-7 rounded-md border-(length:--border-width) px-2 font-mono text-xs transition-colors',
					aspect === value ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-accent hover:text-accent-foreground'
				]}
				onclick={() => (aspect = value)}>{value || 'any'}</button
			>
		{/each}
	</div>
</div>
