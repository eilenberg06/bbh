<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';
	import { overlayClass } from '#lib/components/ui/dialog/index.ts';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: SheetPrimitive.OverlayProps = $props();
</script>

<SheetPrimitive.Overlay bind:ref data-slot="sheet-overlay" class={cn(overlayClass, className)} {...restProps} />
