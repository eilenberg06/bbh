<script lang="ts">
	/* One place in the row: a page, Previous, Next or the dots. */
	import type { HTMLLiAttributes } from 'svelte/elements';
	import type { WithElementRef } from '#lib/utils.ts';

	let { ref = $bindable(null), children, ...restProps }: WithElementRef<HTMLLiAttributes> = $props();
</script>

<li bind:this={ref} data-slot="pagination-item" {...restProps}>
	{@render children?.()}
</li>
