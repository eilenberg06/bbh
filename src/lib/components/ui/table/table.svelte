<script lang="ts">
	/*
	 * shadcn's table: a plain `<table>` in a box that scrolls sideways by itself, so a table wider
	 * than its column never widens the page. While it can scroll, the box is a stop for the
	 * keyboard (arrow keys scroll it) and a named region, so nobody is left without the hidden
	 * columns; while it fits, it is neither.
	 */
	import type { HTMLTableAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		containerClass,
		label,
		children,
		...restProps
	}: WithElementRef<HTMLTableAttributes> & {
		/** Classes for the scrolling box around the table. */
		containerClass?: string;
		/** The name of the scrolling box for a screen reader ("Orders"), used while it can scroll. */
		label?: string;
	} = $props();

	let width = $state(0);
	let inner = $state(0);
	const scrolls = $derived(inner > width + 1);
</script>

<!-- It is a named region whenever it takes the focus; the check cannot see that `role` and `tabindex` go together. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:clientWidth={width}
	data-slot="table-container"
	class={cn(
		'relative w-full overflow-x-auto rounded-[inherit] transition-[box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-hidden',
		containerClass
	)}
	tabindex={scrolls ? 0 : undefined}
	role={scrolls ? 'region' : undefined}
	aria-label={scrolls ? label : undefined}
>
	<table bind:this={ref} bind:offsetWidth={inner} data-slot="table" class={cn('w-full caption-bottom text-sm', className)} {...restProps}>
		{@render children?.()}
	</table>
</div>
