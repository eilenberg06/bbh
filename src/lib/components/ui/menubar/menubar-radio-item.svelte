<script lang="ts">
	/* One choice of a radio group in a menu, with a dot when it is the chosen one. */
	import CircleIcon from '@lucide/svelte/icons/circle';
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import { menubarItemClass } from './menubar-item.svelte';

	let {
		ref = $bindable(null),
		class: className,
		children: childrenProp,
		...restProps
	}: WithoutChildrenOrChild<MenubarPrimitive.RadioItemProps> & { children?: Snippet } = $props();
</script>

<MenubarPrimitive.RadioItem bind:ref data-slot="menubar-radio-item" class={cn(menubarItemClass, 'ps-8', className)} {...restProps}>
	{#snippet children({ checked })}
		<span class="pointer-events-none absolute start-2 flex size-3.5 items-center justify-center" aria-hidden="true">
			{#if checked}
				<CircleIcon class="size-2 fill-current text-foreground" />
			{/if}
		</span>
		{@render childrenProp?.()}
	{/snippet}
</MenubarPrimitive.RadioItem>
