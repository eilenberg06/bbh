<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';

	/**
	 * A tooltip: a word or two about a control, shown on hover and on keyboard focus, gone on
	 * Escape. Never the only place something is said, since a touch screen hardly shows it.
	 * Needs a `Tooltip.Provider` somewhere above it.
	 */
	let { open = $bindable(false), ...restProps }: TooltipPrimitive.RootProps = $props();
</script>

<TooltipPrimitive.Root bind:open {...restProps} />
