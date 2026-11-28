<script lang="ts">
	/* Puts the open list at the end of <body>, over everything; the page gives <body> the brand's look. */
	import { Select as SelectPrimitive } from 'bits-ui';

	let { ...restProps }: SelectPrimitive.PortalProps = $props();
</script>

<SelectPrimitive.Portal {...restProps} />
