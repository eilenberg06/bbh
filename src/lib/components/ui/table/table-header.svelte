<script lang="ts">
	// The head of a table: its rows keep their line below, in the brand's border width.
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLTableSectionElement>> = $props();
</script>

<thead bind:this={ref} data-slot="table-header" class={cn('[&_tr]:border-b-(length:--border-width)', className)} {...restProps}>
	{@render children?.()}
</thead>
