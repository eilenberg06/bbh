<script lang="ts" module>
	/** How an open menu looks, apart from where it sits and how it moves (shared with the kit's picture of one). */
	export const menubarPanel =
		'bg-popover text-popover-foreground min-w-[12rem] overflow-hidden rounded-md border-(length:--border-width) border-border p-1 shadow-md';
</script>

<script lang="ts">
	/*
	 * An open menu, under its name in the bar. It opens and closes like the other floating panels
	 * (`floatIn`: a fade and a slight grow at the brand's speed, only the fade without motion) and
	 * scrolls inside itself when the window is short.
	 */
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { floatIn } from '#lib/components/ui/popover/index.ts';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import MenubarPortal from './menubar-portal.svelte';

	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 8,
		alignOffset = -4,
		align = 'start',
		portalProps,
		...restProps
	}: MenubarPrimitive.ContentProps & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof MenubarPortal>>;
	} = $props();
</script>

<MenubarPortal {...portalProps}>
	<MenubarPrimitive.Content
		bind:ref
		data-slot="menubar-content"
		{sideOffset}
		{align}
		{alignOffset}
		class={cn(
			menubarPanel,
			'z-50 max-h-(--bits-floating-available-height) max-w-[calc(100vw-1rem)] origin-(--bits-floating-transform-origin) overflow-y-auto outline-none',
			floatIn,
			className
		)}
		{...restProps}
	/>
</MenubarPortal>
