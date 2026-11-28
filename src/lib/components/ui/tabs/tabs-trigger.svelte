<script lang="ts" module>
	import { tv } from 'tailwind-variants';

	/*
	 * A tab. It stands above the list's indicator; the chosen one draws its own background or line
	 * only while the indicator is not placed yet (`data-indicator="off"` on the list).
	 */
	export const tabsTriggerVariants = tv({
		base: "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
		variants: {
			variant: {
				default:
					'h-[calc(100%-1px)] flex-1 border-(length:--border-width) border-transparent px-2 py-1 hover:text-foreground group-data-[orientation=vertical]/tabs-list:h-8 group-data-[orientation=vertical]/tabs-list:w-full group-data-[orientation=vertical]/tabs-list:flex-none group-data-[orientation=vertical]/tabs-list:justify-start group-data-[indicator=off]/tabs-list:data-[state=active]:bg-background group-data-[indicator=off]/tabs-list:data-[state=active]:shadow-sm dark:group-data-[indicator=off]/tabs-list:data-[state=active]:border-input dark:group-data-[indicator=off]/tabs-list:data-[state=active]:bg-input/30',
				line: 'h-full rounded-sm px-1 hover:text-foreground group-data-[orientation=vertical]/tabs-list:h-9 group-data-[orientation=vertical]/tabs-list:justify-start group-data-[orientation=vertical]/tabs-list:px-3 group-data-[indicator=off]/tabs-list:data-[state=active]:shadow-[inset_0_-2px_0_var(--primary)] group-data-[orientation=vertical]/tabs-list:group-data-[indicator=off]/tabs-list:data-[state=active]:shadow-[inset_2px_0_0_var(--primary)]'
			}
		},
		defaultVariants: { variant: 'default' }
	});
</script>

<script lang="ts">
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';
	import { getTabsListCtx } from './tabs-list.svelte';

	let { ref = $bindable(null), class: className, ...restProps }: TabsPrimitive.TriggerProps = $props();

	const ctx = getTabsListCtx();
</script>

<TabsPrimitive.Trigger bind:ref data-slot="tabs-trigger" class={cn(tabsTriggerVariants({ variant: ctx.variant }), className)} {...restProps} />
