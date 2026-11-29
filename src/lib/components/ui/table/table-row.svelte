<script lang="ts">
	// A row: a quiet background on hover, and the muted one while it is selected (`data-state="selected"`).
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLTableRowElement>> = $props();
</script>

<tr
	bind:this={ref}
	data-slot="table-row"
	class={cn('border-b-(length:--border-width) transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted', className)}
	{...restProps}
>
	{@render children?.()}
</tr>
