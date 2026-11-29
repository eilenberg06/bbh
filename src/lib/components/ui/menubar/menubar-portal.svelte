<script lang="ts">
	/* Where an open menu is put: the end of <body>, which the kit gives the brand's look. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';

	let { ...restProps }: MenubarPrimitive.PortalProps = $props();
</script>

<MenubarPrimitive.Portal {...restProps} />
