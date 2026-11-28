<script lang="ts">
	/*
	 * shadcn's pagination on bits-ui: the pages of a long list, as a labelled navigation. bits-ui
	 * works out which pages to show (`children` gets `pages`, `range` and `currentPage`); the arrow
	 * keys move between the buttons, Home and End to the first and the last, Enter or Space opens a
	 * page. The root is a size container, so the words of Previous and Next show only where they fit.
	 */
	import { Pagination as PaginationPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		count = 0,
		perPage = 10,
		page = $bindable(1),
		siblingCount = 1,
		'aria-label': label = 'Pages',
		...restProps
	}: PaginationPrimitive.RootProps = $props();
</script>

<PaginationPrimitive.Root
	bind:ref
	bind:page
	role="navigation"
	aria-label={label}
	data-slot="pagination"
	{count}
	{perPage}
	{siblingCount}
	class={cn('@container/pagination mx-auto flex w-full justify-center', className)}
	{...restProps}
/>
