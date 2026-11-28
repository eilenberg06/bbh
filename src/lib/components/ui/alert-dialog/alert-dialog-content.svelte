<script lang="ts">
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { dialogPanel, popIn } from '#lib/components/ui/dialog/index.ts';
	import { cn, type WithoutChild } from '#lib/utils.ts';
	import AlertDialogOverlay from './alert-dialog-overlay.svelte';
	import AlertDialogPortal from './alert-dialog-portal.svelte';

	let {
		ref = $bindable(null),
		class: className,
		portalProps,
		onOpenAutoFocus,
		...restProps
	}: WithoutChild<AlertDialogPrimitive.ContentProps> & {
		portalProps?: WithoutChild<ComponentProps<typeof AlertDialogPortal>>;
	} = $props();

	/*
	 * The focus starts on the answer that does no harm: Enter right after opening must not delete
	 * anything. bits-ui would focus the window itself; a caller can still choose otherwise by
	 * handling `onOpenAutoFocus` and calling `preventDefault`.
	 */
	function focusCancel(event: Event) {
		onOpenAutoFocus?.(event);
		if (event.defaultPrevented) return;
		const cancel = ref?.querySelector<HTMLElement>('[data-slot="alert-dialog-cancel"]');
		if (!cancel) return;
		event.preventDefault();
		cancel.focus();
	}
</script>

<AlertDialogPortal {...portalProps}>
	<AlertDialogOverlay />
	<AlertDialogPrimitive.Content
		bind:ref
		data-slot="alert-dialog-content"
		onOpenAutoFocus={focusCancel}
		class={cn(
			dialogPanel,
			'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto outline-none',
			popIn,
			className
		)}
		{...restProps}
	/>
</AlertDialogPortal>
