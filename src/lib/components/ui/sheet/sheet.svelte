<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';

	/** A sheet: a dialog that slides in from an edge, for navigation on a phone, filters, details. */
	let { open = $bindable(false), ...restProps }: SheetPrimitive.RootProps = $props();
</script>

<SheetPrimitive.Root bind:open {...restProps} />
