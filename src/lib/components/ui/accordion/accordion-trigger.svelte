<script lang="ts" module>
	/** How a section's heading looks; exported for the kit's pictures of its states. */
	export const accordionTriggerClass =
		'flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-start text-sm font-medium underline-offset-4 transition-[color,box-shadow] outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180';

	/** Its chevron, which turns at the brand's speed (and not at all without motion). */
	export const accordionChevronClass =
		'pointer-events-none size-4 shrink-0 translate-y-0.5 text-muted-foreground transition-transform duration-(--duration) ease-brand motion-reduce:transition-none';
</script>

<script lang="ts">
	/*
	 * The heading of a section, as a button inside a real heading (level 3 unless told otherwise),
	 * so the sections show in a screen reader's list of headings.
	 */
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { Accordion as AccordionPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		level = 3,
		children,
		...restProps
	}: WithoutChild<AccordionPrimitive.TriggerProps> & {
		level?: AccordionPrimitive.HeaderProps['level'];
	} = $props();
</script>

<AccordionPrimitive.Header {level} class="flex">
	<AccordionPrimitive.Trigger bind:ref data-slot="accordion-trigger" class={cn(accordionTriggerClass, className)} {...restProps}>
		{@render children?.()}
		<ChevronDown aria-hidden="true" class={accordionChevronClass} />
	</AccordionPrimitive.Trigger>
</AccordionPrimitive.Header>
