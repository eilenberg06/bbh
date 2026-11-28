<script lang="ts" module>
	/** How a popover looks, apart from where it sits and how it moves (shared with the kit's picture of one). */
	export const popoverPanel =
		'bg-popover text-popover-foreground w-72 rounded-md border-(length:--border-width) p-4 shadow-md';

	/**
	 * Opening and closing of whatever floats beside its trigger (popover, hover card, tooltip): a
	 * fade, a slight grow from the trigger's side, at the brand's speed; only the fade without motion.
	 */
	export const floatIn =
		'duration-(--duration) ease-brand motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2';
</script>

<script lang="ts">
	import { Popover as PopoverPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import PopoverPortal from './popover-portal.svelte';

	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 4,
		align = 'center',
		portalProps,
		...restProps
	}: PopoverPrimitive.ContentProps & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof PopoverPortal>>;
	} = $props();
</script>

<PopoverPortal {...portalProps}>
	<PopoverPrimitive.Content
		bind:ref
		data-slot="popover-content"
		{sideOffset}
		{align}
		class={cn(
			popoverPanel,
			'z-50 max-w-[calc(100vw-1rem)] origin-(--bits-popover-content-transform-origin) outline-hidden',
			floatIn,
			className
		)}
		{...restProps}
	/>
</PopoverPortal>
