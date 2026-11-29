<script lang="ts">
	/* Back one page. Its word shows where the row has room; on the first page it is switched off. */
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { Pagination as PaginationPrimitive } from 'bits-ui';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';
	import { keepFocus } from './keep-focus.ts';

	let { ref = $bindable(null), class: className, children, onclick, ...restProps }: PaginationPrimitive.PrevButtonProps = $props();
</script>

{#snippet fallback()}
	<ChevronLeft aria-hidden="true" class="rtl:rotate-180" />
	<span class="hidden @sm/pagination:block">Previous</span>
{/snippet}

<PaginationPrimitive.PrevButton
	bind:ref
	aria-label="Previous page"
	data-slot="pagination-prev-button"
	class={cn(buttonVariants({ variant: 'ghost' }), 'gap-1 px-2.5 @sm/pagination:ps-2', className)}
	children={children ?? fallback}
	onclick={(event) => {
		onclick?.(event);
		keepFocus(ref);
	}}
	{...restProps}
/>
