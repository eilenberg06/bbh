<script lang="ts">
	/*
	 * The open list, in a portal at the end of <body>. At least as wide as the trigger, never taller
	 * than the room there is; arrows appear at the ends when it scrolls.
	 */
	import { Select as SelectPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { floatIn } from '#lib/components/ui/popover/index.ts';
	import { cn, type WithoutChild, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import SelectPortal from './select-portal.svelte';
	import SelectScrollDownButton from './select-scroll-down-button.svelte';
	import SelectScrollUpButton from './select-scroll-up-button.svelte';

	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 4,
		portalProps,
		children,
		preventScroll = true,
		...restProps
	}: WithoutChild<SelectPrimitive.ContentProps> & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof SelectPortal>>;
	} = $props();
</script>

<SelectPortal {...portalProps}>
	<SelectPrimitive.Content
		bind:ref
		{sideOffset}
		{preventScroll}
		data-slot="select-content"
		class={cn(
			'relative z-50 max-h-(--bits-select-content-available-height) min-w-[8rem] origin-(--bits-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border-(length:--border-width) bg-popover text-popover-foreground shadow-md',
			// Opens and closes like the other floating panels, at the brand's speed and curve.
			floatIn,
			className
		)}
		{...restProps}
	>
		<SelectScrollUpButton />
		<SelectPrimitive.Viewport class="h-(--bits-select-anchor-height) w-full min-w-(--bits-select-anchor-width) scroll-my-1 p-1">
			{@render children?.()}
		</SelectPrimitive.Viewport>
		<SelectScrollDownButton />
	</SelectPrimitive.Content>
</SelectPortal>
