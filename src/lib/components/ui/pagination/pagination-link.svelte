<script lang="ts">
	/*
	 * The button of one page. The page that is open is outlined and announced as the current page;
	 * its number is the default content.
	 */
	import { Pagination as PaginationPrimitive } from 'bits-ui';
	import { buttonVariants, type ButtonSize } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		size = 'default',
		isActive = false,
		page,
		children,
		...restProps
	}: PaginationPrimitive.PageProps & {
		size?: ButtonSize;
		isActive?: boolean;
	} = $props();
</script>

{#snippet fallback()}
	{page.value}
{/snippet}

<PaginationPrimitive.Page
	bind:ref
	{page}
	aria-current={isActive ? 'page' : undefined}
	data-slot="pagination-link"
	data-active={isActive || undefined}
	class={cn(buttonVariants({ variant: isActive ? 'outline' : 'ghost', size }), 'min-w-9 px-2 tabular-nums', className)}
	children={children ?? fallback}
	{...restProps}
/>
