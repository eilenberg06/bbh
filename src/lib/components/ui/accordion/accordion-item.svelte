<script lang="ts">
	/* One section of an accordion: its heading and what it opens, with a line between sections. */
	import { Accordion as AccordionPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: AccordionPrimitive.ItemProps = $props();
</script>

<AccordionPrimitive.Item
	bind:ref
	data-slot="accordion-item"
	class={cn('border-b-(length:--border-width) border-border last:border-b-0', className)}
	{...restProps}
/>
