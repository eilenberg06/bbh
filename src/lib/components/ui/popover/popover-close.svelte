<script lang="ts">
	import { Popover as PopoverPrimitive } from 'bits-ui';

	// A plain button, not a submit button: inside a form, Enter in a field must not close.
	let { ref = $bindable(null), type = 'button', ...restProps }: PopoverPrimitive.CloseProps = $props();
</script>

<PopoverPrimitive.Close bind:ref data-slot="popover-close" {type} {...restProps} />
