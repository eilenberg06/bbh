<script lang="ts">
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';
	import { buttonVariants, type ButtonVariant } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';
	import { getClose } from './alert-dialog.svelte';

	/**
	 * The answer that goes ahead. Pass `variant="destructive"` when it cannot be undone. A click
	 * runs `onclick` and closes the alert dialog, as in shadcn/ui; to keep it open (while
	 * something is saved, say), call `preventDefault` in `onclick` and close it yourself.
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		type = 'button',
		onclick,
		...restProps
	}: AlertDialogPrimitive.ActionProps & { variant?: ButtonVariant } = $props();

	const close = getClose();
</script>

<AlertDialogPrimitive.Action
	bind:ref
	data-slot="alert-dialog-action"
	{type}
	class={cn(buttonVariants({ variant }), className)}
	onclick={(event) => {
		onclick?.(event);
		if (!event.defaultPrevented) close();
	}}
	{...restProps}
/>
