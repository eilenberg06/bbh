<script lang="ts">
	/*
	 * shadcn's tabs on bits-ui: one panel of several in view, chosen by its tab. The arrow keys move
	 * between the tabs (up and down when they stand upright), Home and End to the first and the last.
	 */
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), value = $bindable(''), class: className, ...restProps }: TabsPrimitive.RootProps = $props();
</script>

<TabsPrimitive.Root
	bind:ref
	bind:value
	data-slot="tabs"
	class={cn('flex min-w-0 flex-col gap-2 data-[orientation=vertical]:flex-row', className)}
	{...restProps}
/>
