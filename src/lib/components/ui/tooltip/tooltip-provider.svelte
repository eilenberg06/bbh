<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';

	/** Shares the delay among the tooltips inside it: once one is open, the next opens at once. */
	let { delayDuration = 300, ...restProps }: TooltipPrimitive.ProviderProps = $props();
</script>

<TooltipPrimitive.Provider {delayDuration} {...restProps} />
