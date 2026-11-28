<script lang="ts">
	/*
	 * Steps left out of a long breadcrumb, as three dots. Alone it is a picture; put it inside a
	 * menu's button (which then names what it opens) to make the steps reachable.
	 */
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef, type WithoutChildren } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: WithoutChildren<WithElementRef<HTMLAttributes<HTMLSpanElement>>> = $props();
</script>

<span
	bind:this={ref}
	data-slot="breadcrumb-ellipsis"
	aria-hidden="true"
	class={cn('flex size-9 items-center justify-center', className)}
	{...restProps}
>
	<Ellipsis class="size-4" />
</span>
