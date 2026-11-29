<script lang="ts" module>
	/**
	 * How a tooltip looks: the text colour as its background, so it reads as a quiet aside on any
	 * brand colour and its contrast is the page's own text contrast. Shared with the kit's picture.
	 */
	export const tooltipPanel = 'bg-foreground text-background w-fit max-w-xs rounded-md px-3 py-1.5 text-xs text-balance';
</script>

<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { floatIn } from '#lib/components/ui/popover/index.ts';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import TooltipPortal from './tooltip-portal.svelte';

	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 4,
		side = 'top',
		children,
		arrowClasses,
		portalProps,
		...restProps
	}: TooltipPrimitive.ContentProps & {
		arrowClasses?: string;
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof TooltipPortal>>;
	} = $props();
</script>

<TooltipPortal {...portalProps}>
	<TooltipPrimitive.Content
		bind:ref
		data-slot="tooltip-content"
		{sideOffset}
		{side}
		class={cn(
			tooltipPanel,
			'z-50 origin-(--bits-tooltip-content-transform-origin)',
			floatIn,
			// A tooltip says how it opened: after the wait it fades in; moving on to the next one
			// while one is open ("instant-open") shows it at once, as the person is already reading.
			'motion-safe:data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95',
			className
		)}
		{...restProps}
	>
		{@render children?.()}
		<TooltipPrimitive.Arrow class={cn('text-foreground', arrowClasses)} />
	</TooltipPrimitive.Content>
</TooltipPortal>
