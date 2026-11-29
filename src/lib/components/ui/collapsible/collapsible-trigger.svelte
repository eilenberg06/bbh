<script lang="ts">
	/* The button of a collapsible. Unstyled, as in shadcn: it is usually a `Button` given through `child`, or styled where it is used. */
	import { Collapsible as CollapsiblePrimitive } from 'bits-ui';

	let { ref = $bindable(null), ...restProps }: CollapsiblePrimitive.TriggerProps = $props();
</script>

<CollapsiblePrimitive.Trigger bind:ref data-slot="collapsible-trigger" {...restProps} />
