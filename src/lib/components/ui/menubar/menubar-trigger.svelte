<script lang="ts" module>
	/** How a menu's name in the bar looks; exported for the kit's picture of an open menu. */
	export const menubarTriggerClass =
		'flex items-center rounded-sm px-2 py-1 text-sm font-medium whitespace-nowrap outline-hidden transition-colors select-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground';
</script>

<script lang="ts">
	/* A menu's name in the bar. It opens the menu, and stays marked while the menu is open. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: MenubarPrimitive.TriggerProps = $props();
</script>

<MenubarPrimitive.Trigger bind:ref data-slot="menubar-trigger" class={cn(menubarTriggerClass, className)} {...restProps} />
