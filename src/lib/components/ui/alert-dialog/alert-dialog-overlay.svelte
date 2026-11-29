<script lang="ts">
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';
	import { overlayClass } from '#lib/components/ui/dialog/index.ts';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: AlertDialogPrimitive.OverlayProps = $props();
</script>

<AlertDialogPrimitive.Overlay bind:ref data-slot="alert-dialog-overlay" class={cn(overlayClass, className)} {...restProps} />
