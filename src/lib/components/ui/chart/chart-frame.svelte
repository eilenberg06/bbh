<script lang="ts">
	/*
	 * What the three charts share around their drawing: the box measures its width (so the drawing
	 * is made at its real size and its text stays readable at half width), follows the pointer,
	 * and is one stop for the keyboard where the arrow keys step through the categories or slices.
	 * The point being read shows in a small panel and is said by a live region, so the values are
	 * reachable without seeing the drawing; the drawing itself is hidden from screen readers.
	 */
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.ts';
	import { stepTo } from './chart.ts';

	let {
		label,
		count,
		active = $bindable(null),
		width = $bindable(0),
		indexAt,
		anchor,
		announce,
		tooltip,
		children,
		class: className
	}: {
		/** What the chart shows, as its name for a screen reader. */
		label: string;
		/** How many categories or slices the arrow keys step through. */
		count: number;
		/** The index being read, or null. */
		active?: number | null;
		/** The measured width of the box, in pixels (0 before the page has run). */
		width?: number;
		/** The index under a point `x` pixels from the box's start, if any. Without it the pointer is left to the drawing. */
		indexAt?: (x: number) => number | null;
		/** Where the panel for an index points to, in pixels from the box's start. */
		anchor?: (index: number) => number;
		/** What a screen reader says for an index. */
		announce: (index: number) => string;
		/** The panel's content for an index. */
		tooltip?: Snippet<[number]>;
		children: Snippet;
		class?: string;
	} = $props();

	let box = $state<HTMLDivElement>();
	let focused = $state(false);
	let tipWidth = $state(0);

	const left = $derived.by(() => {
		if (active === null || !anchor) return 0;
		const at = anchor(active) - tipWidth / 2;
		return Math.max(0, Math.min(at, width - tipWidth));
	});

	function onkeydown(event: KeyboardEvent) {
		const next = stepTo(event.key, active, count);
		if (next === undefined) return;
		event.preventDefault();
		active = next;
	}

	function follow(event: PointerEvent) {
		if (!indexAt || !box) return;
		const rect = box.getBoundingClientRect();
		active = indexAt(event.clientX - rect.left);
	}
</script>

<!--
	A group the keyboard can enter, as the ARIA pattern for a chart asks: the arrow keys inside it
	are what make it interactive, which the check cannot know from the role.
-->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={box}
	bind:clientWidth={width}
	class={cn('relative rounded-md outline-hidden transition-[box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50', className)}
	tabindex={count ? 0 : -1}
	role="group"
	aria-roledescription="chart"
	aria-label={count ? `${label}. The arrow keys read each value.` : label}
	{onkeydown}
	onpointermove={follow}
	onpointerdown={follow}
	onpointerleave={() => {
		if (!focused && indexAt) active = null;
	}}
	onfocus={() => (focused = true)}
	onblur={() => ((focused = false), (active = null))}
>
	{@render children()}
	{#if active !== null && tooltip}
		<div
			bind:offsetWidth={tipWidth}
			aria-hidden="true"
			class="pointer-events-none absolute top-0 z-10 w-max max-w-[min(16rem,100%)] rounded-md border-(length:--border-width) bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md transition-[left] motion-reduce:transition-none"
			style:left="{left}px"
		>
			{@render tooltip(active)}
		</div>
	{/if}
	<p class="sr-only" aria-live="polite">{active === null ? '' : announce(active)}</p>
</div>
