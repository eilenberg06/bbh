<script lang="ts" module>
	/**
	 * The veil behind a dialog. It is the page's own background colour rather than black, so it
	 * dims a light page and a dark page alike. The alert dialog and the sheet use it too.
	 */
	export const overlayClass =
		'fixed inset-0 z-50 bg-background/80 backdrop-blur-[2px] duration-(--duration) ease-brand motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0';
</script>

<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: DialogPrimitive.OverlayProps = $props();
</script>

<DialogPrimitive.Overlay bind:ref data-slot="dialog-overlay" class={cn(overlayClass, className)} {...restProps} />
