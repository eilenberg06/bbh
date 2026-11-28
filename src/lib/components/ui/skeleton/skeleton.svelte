<script lang="ts">
	/*
	 * shadcn's skeleton: the shape of something still loading. It breathes at a pace made of the
	 * brand's own steps and curve, and stands still where the person asked for less movement. It
	 * is a picture (`aria-hidden`): the region that loads says so with `aria-busy`, and a status
	 * text is what a screen reader hears.
	 */
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef, type WithoutChildren } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithoutChildren<WithElementRef<HTMLAttributes<HTMLDivElement>>> = $props();
</script>

<!--
	The muted text colour at a low strength rather than `bg-accent`: in the neutral look the accent
	is a hair from white and a skeleton on a card would hardly show.
-->
<div bind:this={ref} data-slot="skeleton" aria-hidden="true" class={cn('skeleton rounded-md bg-muted-foreground/15', className)} {...restProps}></div>

<style>
	.skeleton {
		animation: breathe calc(var(--duration) * 6) var(--easing) infinite alternate;
	}
	@keyframes breathe {
		to {
			opacity: 0.45;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.skeleton {
			animation: none;
		}
	}
</style>
