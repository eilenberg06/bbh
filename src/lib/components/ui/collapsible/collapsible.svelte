<script lang="ts">
	/*
	 * shadcn's collapsible on bits-ui: one button that shows and hides a part of the page, such as
	 * the rest of a list. Enter or Space toggles it.
	 */
	import { Collapsible as CollapsiblePrimitive } from 'bits-ui';

	let { ref = $bindable(null), open = $bindable(false), ...restProps }: CollapsiblePrimitive.RootProps = $props();
</script>

<CollapsiblePrimitive.Root bind:ref bind:open data-slot="collapsible" {...restProps} />
