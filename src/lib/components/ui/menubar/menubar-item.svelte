<script lang="ts" module>
	/**
	 * How a line of a menu looks: highlighted under the pointer or the arrow keys, dimmed when
	 * switched off, red for what deletes. Shared by the items, the checkbox and radio items and the
	 * submenu's trigger, and by the kit's picture of an open menu.
	 */
	export const menubarItemClass =
		"relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[inset]:ps-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:data-highlighted:bg-destructive/10 data-[variant=destructive]:data-highlighted:text-destructive dark:data-[variant=destructive]:data-highlighted:bg-destructive/20 data-[variant=destructive]:*:[svg]:!text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground";
</script>

<script lang="ts">
	/* A line of a menu that does something when chosen (Enter, Space or a click), and closes the menu. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		inset = undefined,
		variant = 'default',
		...restProps
	}: MenubarPrimitive.ItemProps & {
		inset?: boolean;
		variant?: 'default' | 'destructive';
	} = $props();
</script>

<MenubarPrimitive.Item
	bind:ref
	data-slot="menubar-item"
	data-inset={inset || undefined}
	data-variant={variant}
	class={cn(menubarItemClass, className)}
	{...restProps}
/>
