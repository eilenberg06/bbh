<script lang="ts">
	/* shadcn's select on bits-ui: the root holds the value and whether the list is open. */
	import { Select as SelectPrimitive } from 'bits-ui';

	let { open = $bindable(false), value = $bindable(), ...restProps }: SelectPrimitive.RootProps = $props();
</script>

<!-- `value` is a string or a list of them, by `type`; the cast is shadcn's own way past that union. -->
<SelectPrimitive.Root bind:open bind:value={value as never} {...restProps} />
