<script lang="ts">
	/* The row of page buttons. */
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, children, ...restProps }: WithElementRef<HTMLAttributes<HTMLUListElement>> = $props();
</script>

<ul bind:this={ref} data-slot="pagination-content" class={cn('flex flex-row flex-wrap items-center justify-center gap-1', className)} {...restProps}>
	{@render children?.()}
</ul>
