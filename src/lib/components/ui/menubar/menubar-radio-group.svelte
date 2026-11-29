<script lang="ts">
	/* Lines of a menu of which exactly one is chosen, such as a size or a view. */
	import { Menubar as MenubarPrimitive } from 'bits-ui';

	let { ref = $bindable(null), value = $bindable(''), ...restProps }: MenubarPrimitive.RadioGroupProps = $props();
</script>

<MenubarPrimitive.RadioGroup bind:ref bind:value data-slot="menubar-radio-group" {...restProps} />
