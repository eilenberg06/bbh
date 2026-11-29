<script lang="ts">
	import { Popover as PopoverPrimitive } from 'bits-ui';

	/**
	 * A popover: a small panel beside its trigger with things to do in it (a form, a choice). The
	 * focus moves into it and stays there until Escape, a click outside or a close button.
	 */
	let { open = $bindable(false), ...restProps }: PopoverPrimitive.RootProps = $props();
</script>

<PopoverPrimitive.Root bind:open {...restProps} />
