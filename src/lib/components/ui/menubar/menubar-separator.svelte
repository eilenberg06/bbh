<script lang="ts">
	/* A line between groups of a menu, in the brand's border width. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: MenubarPrimitive.SeparatorProps = $props();
</script>

<MenubarPrimitive.Separator bind:ref data-slot="menubar-separator" class={cn('-mx-1 my-1 h-(--border-width) bg-border', className)} {...restProps} />
