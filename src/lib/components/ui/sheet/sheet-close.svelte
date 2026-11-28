<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';

	// A plain button, not a submit button: inside a form, Enter in a field must not close.
	let { ref = $bindable(null), type = 'button', ...restProps }: SheetPrimitive.CloseProps = $props();
</script>

<SheetPrimitive.Close bind:ref data-slot="sheet-close" {type} {...restProps} />
