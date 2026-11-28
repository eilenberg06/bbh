<script lang="ts">
	/* A group of choices under a heading (`GroupHeading`), read out as one. */
	import { Select as SelectPrimitive } from 'bits-ui';

	let { ref = $bindable(null), ...restProps }: SelectPrimitive.GroupProps = $props();
</script>

<SelectPrimitive.Group bind:ref data-slot="select-group" {...restProps} />
