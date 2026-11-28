<script lang="ts">
	/*
	 * One choice of a radio group. Always a circle, whatever the brand's radius: that is what tells
	 * it from a checkbox at a glance. Border width and colours are the brand's; the empty circle is
	 * edged in the muted text colour, as the checkbox is, so it can be found on a pale background.
	 */
	import { RadioGroup as RadioGroupPrimitive } from 'bits-ui';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithoutChildrenOrChild<RadioGroupPrimitive.ItemProps> = $props();
</script>

<RadioGroupPrimitive.Item
	bind:ref
	data-slot="radio-group-item"
	class={cn(
		'peer aspect-square size-4 shrink-0 rounded-full border-(length:--border-width) border-muted-foreground/60 text-primary shadow-xs transition-[color,background-color,border-color,box-shadow] outline-none dark:bg-input/30',
		'data-[state=checked]:border-primary',
		'enabled:hover:bg-accent dark:enabled:hover:bg-input/50 enabled:data-[state=unchecked]:hover:border-muted-foreground',
		'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
		'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40',
		'disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
	{...restProps}
>
	{#snippet children({ checked })}
		<span data-slot="radio-group-indicator" class="flex items-center justify-center">
			{#if checked}
				<span class="size-2 rounded-full bg-primary"></span>
			{/if}
		</span>
	{/snippet}
</RadioGroupPrimitive.Item>
