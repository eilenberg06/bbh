<script lang="ts">
	/* shadcn's radio group on bits-ui: a group the arrow keys move through, one stop in the tab order. */
	import { RadioGroup as RadioGroupPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		value = $bindable(''),
		...restProps
	}: RadioGroupPrimitive.RootProps = $props();
</script>

<RadioGroupPrimitive.Root bind:ref bind:value data-slot="radio-group" class={cn('grid gap-3', className)} {...restProps} />
