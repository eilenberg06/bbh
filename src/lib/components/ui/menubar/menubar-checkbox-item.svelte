<script lang="ts">
	/*
	 * A line of a menu that is on or off, with a tick when on (a dash when partly). Choosing it
	 * flips it; the menu closes, unless the line says `closeOnSelect={false}`.
	 */
	import CheckIcon from '@lucide/svelte/icons/check';
	import MinusIcon from '@lucide/svelte/icons/minus';
	import { Menubar as MenubarPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import { menubarItemClass } from './menubar-item.svelte';

	let {
		ref = $bindable(null),
		checked = $bindable(false),
		indeterminate = $bindable(false),
		class: className,
		children: childrenProp,
		...restProps
	}: WithoutChildrenOrChild<MenubarPrimitive.CheckboxItemProps> & { children?: Snippet } = $props();
</script>

<MenubarPrimitive.CheckboxItem
	bind:ref
	bind:checked
	bind:indeterminate
	data-slot="menubar-checkbox-item"
	class={cn(menubarItemClass, 'ps-8', className)}
	{...restProps}
>
	{#snippet children({ checked, indeterminate })}
		<span class="pointer-events-none absolute start-2 flex size-3.5 items-center justify-center" aria-hidden="true">
			{#if indeterminate}
				<MinusIcon class="size-4 text-foreground" />
			{:else if checked}
				<CheckIcon class="size-4 text-foreground" />
			{/if}
		</span>
		{@render childrenProp?.()}
	{/snippet}
</MenubarPrimitive.CheckboxItem>
