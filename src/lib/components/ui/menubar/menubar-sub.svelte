<script lang="ts">
	/* A menu inside a menu: its trigger is a line, its content opens beside it. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';

	let { open = $bindable(false), ...restProps }: MenubarPrimitive.SubProps = $props();
</script>

<MenubarPrimitive.Sub bind:open {...restProps} />
