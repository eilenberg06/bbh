<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<!-- Its own end padding keeps a long title clear of the close button in the corner. -->
<div bind:this={ref} data-slot="dialog-header" class={cn('flex flex-col gap-2 pe-6 text-start', className)} {...restProps}>
	{@render children?.()}
</div>
