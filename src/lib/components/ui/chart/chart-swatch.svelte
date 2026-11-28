<script lang="ts">
	/*
	 * The key of one series, as it is drawn in the chart: a patterned square for bars and slices,
	 * a piece of line with its dash and marker for lines. A picture beside the series' name, so it
	 * is hidden from screen readers.
	 */
	import { cn } from '#lib/utils.ts';
	import { colourOf, dashOf, markerOf, markerPath } from './chart.ts';
	import ChartPattern from './chart-pattern.svelte';

	let { index, kind = 'fill', class: className }: { index: number; kind?: 'fill' | 'line'; class?: string } = $props();
	const uid = $props.id();
</script>

{#if kind === 'fill'}
	<svg viewBox="0 0 14 14" class={cn('size-3.5 shrink-0 overflow-visible', className)} aria-hidden="true">
		<defs><ChartPattern id="{uid}-fill" {index} /></defs>
		<rect width="14" height="14" rx="3" fill="url(#{uid}-fill)" />
	</svg>
{:else}
	<svg viewBox="0 0 28 14" class={cn('h-3.5 w-7 shrink-0 overflow-visible', className)} aria-hidden="true">
		<line x1="1" x2="27" y1="7" y2="7" stroke-width="2" stroke-dasharray={dashOf(index)} stroke-linecap="round" style:stroke={colourOf(index)} />
		<path d={markerPath(markerOf(index), 14, 7, 3.6)} class="stroke-background" stroke-width="1.5" style:fill={colourOf(index)} />
	</svg>
{/if}
