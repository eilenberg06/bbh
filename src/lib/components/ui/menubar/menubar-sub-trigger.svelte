<script lang="ts">
	/* The line that opens a submenu: the right arrow (left, right to left), Enter or the pointer. */
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '#lib/utils.ts';
	import { menubarItemClass } from './menubar-item.svelte';

	let {
		ref = $bindable(null),
		class: className,
		inset = undefined,
		children,
		...restProps
	}: WithoutChild<MenubarPrimitive.SubTriggerProps> & { inset?: boolean } = $props();
</script>

<MenubarPrimitive.SubTrigger
	bind:ref
	data-slot="menubar-sub-trigger"
	data-inset={inset || undefined}
	class={cn(menubarItemClass, 'data-[state=open]:bg-accent data-[state=open]:text-accent-foreground', className)}
	{...restProps}
>
	{@render children?.()}
	<ChevronRight class="ms-auto size-4 rtl:rotate-180" aria-hidden="true" />
</MenubarPrimitive.SubTrigger>
