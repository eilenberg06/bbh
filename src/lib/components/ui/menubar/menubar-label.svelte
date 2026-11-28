<script lang="ts">
	/* The name of a group of lines in a menu. Inside a `Group` it labels the group for a screen reader. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		inset = undefined,
		...restProps
	}: MenubarPrimitive.GroupHeadingProps & { inset?: boolean } = $props();
</script>

<MenubarPrimitive.GroupHeading
	bind:ref
	data-slot="menubar-label"
	data-inset={inset || undefined}
	class={cn('px-2 py-1.5 text-xs font-medium text-muted-foreground data-[inset]:ps-8', className)}
	{...restProps}
/>
