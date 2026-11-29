<script lang="ts">
	/*
	 * shadcn's progress bar on bits-ui (`role="progressbar"` with its value for a screen reader).
	 * It fills at the brand's duration and easing, and without movement where the person asked
	 * for less. `value` null is "busy, no idea how long": a short bar that travels along the track,
	 * or stands still in the middle with reduced motion. Its ends follow the brand as the switch's do:
	 * round for a rounded brand, square for a square one. Name it with `aria-label` or
	 * `aria-labelledby`, and say what it measures with `aria-valuetext` where a percentage is not it.
	 */
	import { Progress as ProgressPrimitive } from 'bits-ui';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		indicatorClass,
		max = 100,
		value,
		...restProps
	}: WithoutChildrenOrChild<ProgressPrimitive.RootProps> & {
		/** Classes for the filled part. */
		indicatorClass?: string;
	} = $props();

	const share = $derived(value == null || max <= 0 ? 0 : Math.min(1, Math.max(0, value / max)));
</script>

<ProgressPrimitive.Root
	bind:ref
	data-slot="progress"
	class={cn('relative h-2 w-full overflow-hidden rounded-[calc(var(--radius)*2)] bg-primary/20', className)}
	{value}
	{max}
	{...restProps}
>
	{#if value == null}
		<div data-slot="progress-indicator" class={cn('indeterminate absolute inset-y-0 w-1/3 rounded-[inherit] bg-primary', indicatorClass)}></div>
	{:else}
		<div
			data-slot="progress-indicator"
			class={cn('h-full w-full flex-1 bg-primary transition-transform motion-reduce:transition-none', indicatorClass)}
			style:transform="translateX(-{100 - share * 100}%)"
		></div>
	{/if}
</ProgressPrimitive.Root>

<style>
	/* One crossing takes several of the brand's steps: slow enough to read as "working", in its curve. */
	.indeterminate {
		animation: travel calc(var(--duration) * 8) var(--easing) infinite;
	}
	@keyframes travel {
		from {
			left: -33%;
		}
		to {
			left: 100%;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.indeterminate {
			animation: none;
			left: 33%;
		}
	}
</style>
