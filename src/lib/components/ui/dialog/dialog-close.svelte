<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';

	// A plain button, not a submit button: inside a form, Enter in a field must not close.
	let { ref = $bindable(null), type = 'button', ...restProps }: DialogPrimitive.CloseProps = $props();
</script>

<DialogPrimitive.Close bind:ref data-slot="dialog-close" {type} {...restProps} />
