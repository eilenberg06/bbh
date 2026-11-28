<script lang="ts">
	/* shadcn's breadcrumb: the way from the top of a site to the page that is open, as a labelled navigation. */
	import type { HTMLAttributes } from 'svelte/elements';
	import type { WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		'aria-label': label = 'Breadcrumb',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>> = $props();
</script>

<nav bind:this={ref} data-slot="breadcrumb" aria-label={label} class={className} {...restProps}>
	{@render children?.()}
</nav>
