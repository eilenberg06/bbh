<script lang="ts">
	/* Pages left out between two shown ones. A picture: the buttons around it say where the reader is. */
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef, type WithoutChildren } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: WithoutChildren<WithElementRef<HTMLAttributes<HTMLSpanElement>>> = $props();
</script>

<span
	bind:this={ref}
	aria-hidden="true"
	data-slot="pagination-ellipsis"
	class={cn('flex size-9 items-center justify-center text-muted-foreground', className)}
	{...restProps}
>
	<Ellipsis class="size-4" />
</span>
