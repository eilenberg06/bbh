<script lang="ts">
	/* One menu of the bar: its trigger and its content. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';

	let { ...restProps }: MenubarPrimitive.MenuProps = $props();
</script>

<MenubarPrimitive.Menu {...restProps} />
