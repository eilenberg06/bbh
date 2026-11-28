<script lang="ts">
	/* Lines of a menu that belong together, named by a `Label` inside. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';

	let { ref = $bindable(null), ...restProps }: MenubarPrimitive.GroupProps = $props();
</script>

<MenubarPrimitive.Group bind:ref data-slot="menubar-group" {...restProps} />
