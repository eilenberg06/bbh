<script lang="ts">
	/*
	 * The fill of one series (put it inside `<defs>`): its chart colour with a pattern in the
	 * background colour over it. The pattern is the sign that is not colour; drawn in the
	 * background colour it reads in light and dark alike.
	 */
	import { colourOf, patternOf } from './chart.ts';

	let { id, index }: { id: string; index: number } = $props();

	const pattern = $derived(patternOf(index));
	const turned = $derived(pattern === 'stripes' || pattern === 'crosshatch');
</script>

<pattern {id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform={turned ? 'rotate(45)' : undefined}>
	<rect width="6" height="6" style:fill={colourOf(index)} />
	{#if pattern === 'stripes'}
		<rect width="2.2" height="6" class="fill-background" opacity="0.6" />
	{:else if pattern === 'dots'}
		<circle cx="3" cy="3" r="1.35" class="fill-background" opacity="0.7" />
	{:else if pattern === 'crosshatch'}
		<rect width="1.4" height="6" class="fill-background" opacity="0.6" />
		<rect width="6" height="1.4" class="fill-background" opacity="0.6" />
	{:else if pattern === 'bars'}
		<rect width="6" height="2.2" class="fill-background" opacity="0.6" />
	{/if}
</pattern>
