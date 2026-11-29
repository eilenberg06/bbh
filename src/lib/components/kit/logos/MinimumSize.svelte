<script lang="ts">
	import type { Look } from '#lib/theme.ts';
	import Ground from './Ground.svelte';
	import Mark from './Mark.svelte';
	import { minimum, ratioOf, wholeCanvas, type Measure } from './geometry.ts';

	/**
	 * The logo at real screen sizes: below the smallest allowed (marked as too small), at the
	 * smallest, and larger, so the limit can be seen rather than taken on trust.
	 */
	let { measure, look, name, ground = 'light' }: { measure: Measure | null; look: Look; name: string; ground?: 'light' | 'dark' } = $props();

	const smallest = $derived(minimum(measure?.box ?? wholeCanvas(1, 1)));
	const sizes = $derived([
		{ width: Math.round(smallest.screen / 2), ok: false },
		{ width: smallest.screen, ok: true },
		{ width: smallest.screen * 2, ok: true },
		{ width: smallest.screen * 4, ok: true }
	]);
</script>

<div class="grid gap-4 md:grid-cols-[1fr_16rem] md:items-start">
	<Ground {look} {ground} class="min-w-0 flex-wrap items-end justify-start gap-x-8 gap-y-6 rounded-lg border border-border p-6 sm:p-8">
		{#each sizes as size (size.width)}
			<figure class="flex max-w-full min-w-0 flex-col items-start gap-2">
				<Mark
					{measure}
					label="{name} logo, {size.width} pixels {smallest.side === 'height' ? 'high' : 'wide'}"
					class="max-w-full"
					style={smallest.side === 'height' ? `width: ${(size.width * ratioOf(measure?.box ?? wholeCanvas(1, 1))).toFixed(2)}px` : `width: ${size.width}px`}
				/>
				<figcaption class="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
					{size.width} px
					{#if !size.ok}<span class="rounded-sm border border-destructive px-1 text-foreground">too small</span>{/if}
					{#if size.width === smallest.screen}<span class="rounded-sm border border-primary px-1 text-foreground">smallest</span>{/if}
				</figcaption>
			</figure>
		{/each}
	</Ground>
	<div class="grid gap-3 text-sm">
		<dl class="grid gap-3">
			<div class="rounded-lg border border-border bg-card p-4 text-card-foreground">
				<dt class="eyebrow text-muted-foreground">On screen</dt>
				<dd class="heading mt-1 text-2xl">{smallest.screen} px {smallest.side === 'height' ? 'high' : 'wide'}</dd>
			</div>
			<div class="rounded-lg border border-border bg-card p-4 text-card-foreground">
				<dt class="eyebrow text-muted-foreground">In print</dt>
				<dd class="heading mt-1 text-2xl">{smallest.print} mm {smallest.side === 'height' ? 'high' : 'wide'}</dd>
			</div>
		</dl>
		<p class="text-muted-foreground">
			{#if smallest.kind === 'compact'}
				A compact mark holds up small. Below this, use the favicon, which is made for tiny sizes.
			{:else}
				A {smallest.side === 'height' ? 'tall' : 'wide'} logo needs room for its detail. Where there is less, use the mark on its own or the app icon.
			{/if}
		</p>
	</div>
</div>
