<script lang="ts">
	/* On one page. Its word shows where the row has room; on the last page it is switched off. */
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Pagination as PaginationPrimitive } from 'bits-ui';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';
	import { keepFocus } from './keep-focus.ts';

	let { ref = $bindable(null), class: className, children, onclick, ...restProps }: PaginationPrimitive.NextButtonProps = $props();
</script>

{#snippet fallback()}
	<span class="hidden @sm/pagination:block">Next</span>
	<ChevronRight aria-hidden="true" class="rtl:rotate-180" />
{/snippet}

<PaginationPrimitive.NextButton
	bind:ref
	aria-label="Next page"
	data-slot="pagination-next-button"
	class={cn(buttonVariants({ variant: 'ghost' }), 'gap-1 px-2.5 @sm/pagination:pe-2', className)}
	children={children ?? fallback}
	onclick={(event) => {
		onclick?.(event);
		keepFocus(ref);
	}}
	{...restProps}
/>
