<script lang="ts" module>
	/**
	 * How the dialog's window looks, apart from where it sits and how it moves. Exported so that a
	 * picture of the open dialog (the kit draws one in place) cannot drift from the real thing.
	 */
	export const dialogPanel =
		'bg-background text-foreground grid w-full max-w-[calc(100%-2rem)] gap-4 rounded-lg border-(length:--border-width) p-6 shadow-lg sm:max-w-lg';

	/** The close button in the corner of a dialog or a sheet. */
	export const closeClass =
		"absolute end-4 top-4 rounded-sm opacity-70 transition-opacity outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

	/** Opening and closing: a fade and a slight grow, at the brand's speed; only the fade without motion. */
	export const popIn =
		'duration-(--duration) ease-brand motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95';
</script>

<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import type { ComponentProps, Snippet } from 'svelte';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import DialogOverlay from './dialog-overlay.svelte';
	import DialogPortal from './dialog-portal.svelte';

	let {
		ref = $bindable(null),
		class: className,
		portalProps,
		children,
		showCloseButton = true,
		...restProps
	}: WithoutChildrenOrChild<DialogPrimitive.ContentProps> & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof DialogPortal>>;
		children: Snippet;
		/** The x in the corner. Escape and a click outside close the dialog either way. */
		showCloseButton?: boolean;
	} = $props();
</script>

<DialogPortal {...portalProps}>
	<DialogOverlay />
	<DialogPrimitive.Content
		bind:ref
		data-slot="dialog-content"
		class={cn(
			dialogPanel,
			// A tall dialog scrolls inside itself instead of running off a short screen.
			'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto outline-none',
			popIn,
			className
		)}
		{...restProps}
	>
		{@render children?.()}
		{#if showCloseButton}
			<DialogPrimitive.Close type="button" class={closeClass}>
				<XIcon aria-hidden="true" />
				<span class="sr-only">Close</span>
			</DialogPrimitive.Close>
		{/if}
	</DialogPrimitive.Content>
</DialogPortal>
