<script lang="ts">
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';

	/** The answer that changes nothing. It has the focus when the alert dialog opens. */
	let { ref = $bindable(null), type = 'button', class: className, ...restProps }: AlertDialogPrimitive.CancelProps = $props();
</script>

<AlertDialogPrimitive.Cancel
	bind:ref
	data-slot="alert-dialog-cancel"
	{type}
	class={cn(buttonVariants({ variant: 'outline' }), className)}
	{...restProps}
/>
