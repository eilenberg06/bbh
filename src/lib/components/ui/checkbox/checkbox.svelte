<script lang="ts">
	/*
	 * shadcn's checkbox on bits-ui, in the brand's look: its border width, a corner that follows the
	 * brand's radius, and a hover state the original lacks, so every state can be shown.
	 */
	import { Checkbox as CheckboxPrimitive } from 'bits-ui';
	import CheckIcon from '@lucide/svelte/icons/check';
	import MinusIcon from '@lucide/svelte/icons/minus';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		checked = $bindable(false),
		indeterminate = $bindable(false),
		class: className,
		...restProps
	}: WithoutChildrenOrChild<CheckboxPrimitive.RootProps> = $props();
</script>

<!--
	The corner is the brand's smallest radius, capped: on a box this small a very round brand would
	otherwise turn the checkbox into a circle, and a circle reads as a radio button. The empty box is
	edged in the muted text colour, not the input border: a brand's input border is often too pale
	to find a 16 px box by (it needs 3 to 1 against the background).
-->
<CheckboxPrimitive.Root
	bind:ref
	data-slot="checkbox"
	class={cn(
		'peer flex size-4 shrink-0 items-center justify-center rounded-[min(var(--radius-sm),0.3rem)] border-(length:--border-width) border-muted-foreground/60 shadow-xs transition-[color,background-color,border-color,box-shadow] outline-none dark:bg-input/30',
		'enabled:data-[state=unchecked]:hover:border-muted-foreground enabled:data-[state=unchecked]:hover:bg-accent dark:enabled:data-[state=unchecked]:hover:bg-input/50',
		'data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:data-[state=checked]:bg-primary enabled:data-[state=checked]:hover:bg-primary/90',
		'data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground dark:data-[state=indeterminate]:bg-primary enabled:data-[state=indeterminate]:hover:bg-primary/90',
		'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:ring-ring',
		'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40',
		'disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
	bind:checked
	bind:indeterminate
	{...restProps}
>
	{#snippet children({ checked, indeterminate })}
		<div data-slot="checkbox-indicator" class="text-current transition-none">
			{#if indeterminate}
				<MinusIcon class="size-3.5" aria-hidden="true" />
			{:else if checked}
				<CheckIcon class="size-3.5" aria-hidden="true" />
			{/if}
		</div>
	{/snippet}
</CheckboxPrimitive.Root>
