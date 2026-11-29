<script lang="ts">
	/*
	 * The mark between two steps: a chevron that points the reading way (it turns round right to
	 * left), or whatever is given as children. Hidden from screen readers, which read the list.
	 */
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { HTMLLiAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, children, ...restProps }: WithElementRef<HTMLLiAttributes> = $props();
</script>

<li
	bind:this={ref}
	data-slot="breadcrumb-separator"
	role="presentation"
	aria-hidden="true"
	class={cn('[&>svg]:size-3.5', className)}
	{...restProps}
>
	{#if children}
		{@render children()}
	{:else}
		<ChevronRight class="rtl:rotate-180" />
	{/if}
</li>
