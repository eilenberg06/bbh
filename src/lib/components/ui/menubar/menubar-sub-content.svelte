<script lang="ts">
	/* A submenu, open beside its line, in the same look and motion as the menu. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import { floatIn } from '#lib/components/ui/popover/index.ts';
	import { cn } from '#lib/utils.ts';
	import { menubarPanel } from './menubar-content.svelte';
	import MenubarPortal from './menubar-portal.svelte';

	let { ref = $bindable(null), class: className, sideOffset = 6, ...restProps }: MenubarPrimitive.SubContentProps = $props();
</script>

<MenubarPortal>
	<MenubarPrimitive.SubContent
		bind:ref
		{sideOffset}
		data-slot="menubar-sub-content"
		class={cn(
			menubarPanel,
			'z-50 min-w-[8rem] max-h-(--bits-floating-available-height) origin-(--bits-floating-transform-origin) overflow-y-auto outline-none',
			floatIn,
			className
		)}
		{...restProps}
	/>
</MenubarPortal>
