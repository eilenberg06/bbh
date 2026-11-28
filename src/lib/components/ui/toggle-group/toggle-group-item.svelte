<script lang="ts">
	/*
	 * One toggle of a toggle group. Without spacing the items join into one bar: only the outer
	 * corners are rounded and neighbours share a border (start and end, so it reads right to left too).
	 */
	import { ToggleGroup as ToggleGroupPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';
	import { toggleVariants, type ToggleVariants } from '#lib/components/ui/toggle/index.ts';
	import { getToggleGroupCtx } from './toggle-group.svelte';

	let {
		ref = $bindable(null),
		value,
		class: className,
		size,
		variant,
		...restProps
	}: ToggleGroupPrimitive.ItemProps & ToggleVariants = $props();

	const ctx = getToggleGroupCtx();
</script>

<ToggleGroupPrimitive.Item
	bind:ref
	data-slot="toggle-group-item"
	data-variant={ctx.variant || variant}
	data-size={ctx.size || size}
	data-spacing={ctx.spacing ?? 0}
	class={cn(
		toggleVariants({ variant: ctx.variant || variant, size: ctx.size || size }),
		'w-auto min-w-0 shrink-0 px-3 focus:z-10 focus-visible:z-10',
		'data-[spacing=0]:rounded-none data-[spacing=0]:shadow-none data-[spacing=0]:first:rounded-s-md data-[spacing=0]:last:rounded-e-md',
		'data-[spacing=0]:data-[variant=outline]:border-s-0 data-[spacing=0]:data-[variant=outline]:first:border-s-(length:--border-width)',
		className
	)}
	{value}
	{...restProps}
/>
