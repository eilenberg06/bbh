<script lang="ts">
	import type { Look } from '#lib/theme.ts';
	import Ground from './Ground.svelte';
	import Mark from './Mark.svelte';
	import { tileWidth, type Measure } from './geometry.ts';

	/**
	 * What not to do with the logo, shown on the real logo rather than described: each tile breaks
	 * one rule, so a person recognises the mistake when they make it.
	 */
	let {
		measure,
		look,
		name,
		headline,
		ground = 'light'
	}: { measure: Measure | null; look: Look; name: string; headline: string; ground?: 'light' | 'dark' } = $props();

	// A tall logo is held to the tile's height; a wide one takes half its width.
	const tall = $derived(tileWidth(measure));
	const size = $derived(tall ? '' : 'w-1/2 max-w-40');
	const width = $derived(tall ? `width: ${tall};` : '');

	const DONTS = [
		{ id: 'stretch', title: 'Do not stretch or squash it', note: 'Scale it only with its proportions locked.' },
		{ id: 'recolour', title: 'Do not recolour it', note: 'Use the versions that exist: full colour, black, white.' },
		{ id: 'crowd', title: 'Do not crowd it', note: 'Keep the clear space free of text and other shapes.' },
		{ id: 'rotate', title: 'Do not tilt or turn it', note: 'It always stands upright.' },
		{ id: 'fade', title: 'Do not fade it or lose it in the ground', note: 'Put it on a ground it stands out on, at full strength.' }
	] as const;
</script>

<ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
	{#each DONTS as dont (dont.id)}
		<li class="flex break-inside-avoid flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm">
			<Ground {look} {ground} class="relative h-40 overflow-hidden border-b border-border p-6 {dont.id === 'fade' ? 'bg-secondary' : ''}">
				{#if dont.id === 'stretch'}
					<Mark {measure} class={size} style="{width} transform: scale(1.5, 0.7)" />
				{:else if dont.id === 'recolour'}
					<Mark {measure} recolour class={size} style={width} />
				{:else if dont.id === 'crowd'}
					<div class="flex min-w-0 items-center gap-0.5">
						<Mark {measure} class="shrink-0 {tall ? '' : 'w-16'}" style={tall ? `width: ${tileWidth(measure, '5rem')}` : undefined} />
						<p class="heading line-clamp-3 min-w-0 text-sm/tight">{headline}</p>
					</div>
				{:else if dont.id === 'rotate'}
					<Mark {measure} class={size} style="{width} transform: rotate(-14deg)" />
				{:else}
					<Mark {measure} class="{size} opacity-25" style={width} />
				{/if}
				<span
					class="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-destructive text-sm font-medium text-white"
					aria-hidden="true">✕</span
				>
			</Ground>
			<div class="p-4">
				<h3 class="font-medium"><span class="sr-only">Wrong: </span>{dont.title}</h3>
				<p class="mt-1 text-sm text-muted-foreground">{dont.note}</p>
			</div>
		</li>
	{/each}
</ul>
<p class="sr-only">Each picture above shows the {name} logo used the wrong way.</p>
