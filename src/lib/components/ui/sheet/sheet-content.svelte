<script lang="ts" module>
	import { tv, type VariantProps } from 'tailwind-variants';

	/**
	 * A sheet slides in from one edge of the screen and covers that side. The look (`base` and the
	 * side's border) is shared with the kit's picture of an open sheet; where it sits and how it
	 * moves are added by the live component only.
	 */
	export const sheetVariants = tv({
		base: 'bg-background text-foreground flex flex-col gap-4 shadow-lg',
		variants: {
			side: {
				top: 'border-b-(length:--border-width)',
				bottom: 'border-t-(length:--border-width)',
				left: 'border-e-(length:--border-width)',
				right: 'border-s-(length:--border-width)'
			}
		},
		defaultVariants: { side: 'right' }
	});

	const PLACE = {
		top: 'inset-x-0 top-0 max-h-[85dvh] data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top',
		bottom: 'inset-x-0 bottom-0 max-h-[85dvh] data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
		left: 'inset-y-0 left-0 h-full w-3/4 max-w-sm data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left',
		right: 'inset-y-0 right-0 h-full w-3/4 max-w-sm data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right'
	} as const;

	export type Side = NonNullable<VariantProps<typeof sheetVariants>['side']>;
</script>

<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Dialog as SheetPrimitive } from 'bits-ui';
	import type { ComponentProps, Snippet } from 'svelte';
	import { closeClass } from '#lib/components/ui/dialog/index.ts';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import SheetOverlay from './sheet-overlay.svelte';
	import SheetPortal from './sheet-portal.svelte';

	let {
		ref = $bindable(null),
		class: className,
		side = 'right',
		portalProps,
		children,
		showCloseButton = true,
		...restProps
	}: WithoutChildrenOrChild<SheetPrimitive.ContentProps> & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof SheetPortal>>;
		side?: Side;
		children: Snippet;
		showCloseButton?: boolean;
	} = $props();
</script>

<SheetPortal {...portalProps}>
	<SheetOverlay />
	<SheetPrimitive.Content
		bind:ref
		data-slot="sheet-content"
		data-side={side}
		class={cn(
			sheetVariants({ side }),
			'fixed z-50 overflow-y-auto outline-none',
			// Further to travel than a dialog, so a touch longer than the brand's duration, on its curve.
			'duration-[calc(var(--duration)*1.5)] ease-brand motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out',
			PLACE[side],
			className
		)}
		{...restProps}
	>
		{@render children?.()}
		{#if showCloseButton}
			<SheetPrimitive.Close type="button" class={closeClass}>
				<XIcon aria-hidden="true" />
				<span class="sr-only">Close</span>
			</SheetPrimitive.Close>
		{/if}
	</SheetPrimitive.Content>
</SheetPortal>
