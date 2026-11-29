<script lang="ts">
	/*
	 * An open dropdown menu, in a portal at the end of <body>. It opens and closes like the other
	 * floating panels (`floatIn`: a fade and a slight grow at the brand's speed and curve, only the
	 * fade without motion), never taller than the room there is.
	 */
	import { floatIn } from '#lib/components/ui/popover/index.ts';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import DropdownMenuPortal from './dropdown-menu-portal.svelte';
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';

	let {
		ref = $bindable(null),
		sideOffset = 4,
		portalProps,
		class: className,
		...restProps
	}: DropdownMenuPrimitive.ContentProps & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof DropdownMenuPortal>>;
	} = $props();
</script>

<DropdownMenuPortal {...portalProps}>
	<DropdownMenuPrimitive.Content
		bind:ref
		data-slot="dropdown-menu-content"
		{sideOffset}
		class={cn(
			'bg-popover text-popover-foreground z-50 max-h-(--bits-dropdown-menu-content-available-height) min-w-[8rem] origin-(--bits-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border-(length:--border-width) p-1 shadow-md outline-none',
			floatIn,
			className
		)}
		{...restProps}
	/>
</DropdownMenuPortal>
