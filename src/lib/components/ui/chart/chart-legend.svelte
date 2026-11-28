<script lang="ts">
	/*
	 * The key of a chart: each series' sign beside its name, and optionally its value. The names
	 * are what tells the series apart; the signs only tie them to the drawing.
	 */
	import { cn } from '#lib/utils.ts';
	import ChartSwatch from './chart-swatch.svelte';

	let {
		items,
		kind = 'fill',
		active = null,
		class: className
	}: {
		items: { label: string; index: number; value?: string }[];
		kind?: 'fill' | 'line';
		/** The item being read in the chart, drawn stronger than the rest. */
		active?: number | null;
		class?: string;
	} = $props();
</script>

<ul class={cn('flex flex-wrap gap-x-4 gap-y-1.5 text-sm', className)} aria-label="Key">
	{#each items as item, i (i)}
		<li
			class={[
				'flex min-w-0 items-center gap-2 transition-opacity motion-reduce:transition-none',
				active !== null && active !== i && 'opacity-50'
			]}
		>
			<ChartSwatch index={item.index} {kind} />
			<span class="min-w-0">{item.label}</span>
			{#if item.value}<span class="text-muted-foreground tabular-nums">{item.value}</span>{/if}
		</li>
	{/each}
</ul>
