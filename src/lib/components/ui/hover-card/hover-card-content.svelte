<script lang="ts" module>
	/** How a hover card looks, apart from where it sits and how it moves (shared with the kit's picture). */
	export const hoverCardPanel =
		'bg-popover text-popover-foreground w-64 rounded-md border-(length:--border-width) p-4 shadow-md';
</script>

<script lang="ts">
	import { LinkPreview as HoverCardPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { floatIn } from '#lib/components/ui/popover/index.ts';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import HoverCardPortal from './hover-card-portal.svelte';

	let {
		ref = $bindable(null),
		class: className,
		align = 'center',
		sideOffset = 4,
		portalProps,
		...restProps
	}: HoverCardPrimitive.ContentProps & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof HoverCardPortal>>;
	} = $props();
</script>

<HoverCardPortal {...portalProps}>
	<HoverCardPrimitive.Content
		bind:ref
		data-slot="hover-card-content"
		{align}
		{sideOffset}
		class={cn(
			hoverCardPanel,
			'z-50 max-w-[calc(100vw-1rem)] origin-(--bits-link-preview-content-transform-origin) outline-hidden',
			floatIn,
			className
		)}
		{...restProps}
	/>
</HoverCardPortal>
