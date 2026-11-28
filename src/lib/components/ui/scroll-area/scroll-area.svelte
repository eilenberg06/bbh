<script lang="ts">
	/*
	 * shadcn's scroll area on bits-ui: a box that scrolls with thin bars of its own in the brand's
	 * colours, the same on every system. The box itself is a stop for the keyboard (the arrow keys
	 * and Page Up and Down scroll it), so give it a `label` saying what is in it.
	 */
	import { ScrollArea as ScrollAreaPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '#lib/utils.ts';
	import Scrollbar from './scroll-area-scrollbar.svelte';

	let {
		ref = $bindable(null),
		class: className,
		viewportClass,
		orientation = 'vertical',
		scrollbarXClasses = '',
		scrollbarYClasses = '',
		label,
		children,
		...restProps
	}: WithoutChild<ScrollAreaPrimitive.RootProps> & {
		/** Which way it scrolls. */
		orientation?: 'vertical' | 'horizontal' | 'both';
		viewportClass?: string;
		scrollbarXClasses?: string;
		scrollbarYClasses?: string;
		/** What is in the box, for a screen reader ("Recent orders"). */
		label?: string;
	} = $props();
</script>

<ScrollAreaPrimitive.Root bind:ref data-slot="scroll-area" class={cn('relative min-w-0', className)} {...restProps}>
	<ScrollAreaPrimitive.Viewport
		data-slot="scroll-area-viewport"
		tabindex={0}
		role={label ? 'region' : undefined}
		aria-label={label}
		class={cn(
			'size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset',
			viewportClass
		)}
	>
		{@render children?.()}
	</ScrollAreaPrimitive.Viewport>
	{#if orientation === 'vertical' || orientation === 'both'}
		<Scrollbar orientation="vertical" class={scrollbarYClasses} />
	{/if}
	{#if orientation === 'horizontal' || orientation === 'both'}
		<Scrollbar orientation="horizontal" class={scrollbarXClasses} />
	{/if}
	<ScrollAreaPrimitive.Corner />
</ScrollAreaPrimitive.Root>
