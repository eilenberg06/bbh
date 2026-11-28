<script lang="ts">
	// The alert's title: one line, beside the icon. Long titles wrap rather than being cut.
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, children, ...restProps }: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div bind:this={ref} data-slot="alert-title" class={cn('col-start-2 min-h-4 font-medium tracking-tight', className)} {...restProps}>
	{@render children?.()}
</div>
