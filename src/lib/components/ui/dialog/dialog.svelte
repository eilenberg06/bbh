<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';

	/** A dialog: a window over the page that keeps the focus until it is closed. */
	let { open = $bindable(false), ...restProps }: DialogPrimitive.RootProps = $props();
</script>

<DialogPrimitive.Root bind:open {...restProps} />
