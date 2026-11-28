<script lang="ts">
	/*
	 * shadcn's menubar on bits-ui: a row of menus, as at the top of a desktop program. Tab reaches
	 * the bar; the arrow keys move along it and, once a menu is open, from menu to menu; Enter,
	 * Space or the down arrow opens one; Home and End go to the first and the last; Escape closes.
	 */
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), value = $bindable(''), class: className, ...restProps }: MenubarPrimitive.RootProps = $props();
</script>

<MenubarPrimitive.Root
	bind:ref
	bind:value
	data-slot="menubar"
	class={cn('flex h-9 w-fit max-w-full items-center gap-1 rounded-md border-(length:--border-width) border-border bg-background p-1 shadow-xs', className)}
	{...restProps}
/>
