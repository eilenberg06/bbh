<script lang="ts">
	/*
	 * shadcn's accordion on bits-ui: headings that open the section under them, one at a time
	 * (`type="single"`) or several (`type="multiple"`). Enter or Space opens and closes; the arrow
	 * keys move between the headings, Home and End to the first and the last.
	 */
	import { Accordion as AccordionPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		value = $bindable(),
		...restProps
	}: AccordionPrimitive.RootProps = $props();
</script>

<!--
	Discriminated unions and destructuring (needed for a bindable) do not get along, so `value` is
	cast to `never`, as in shadcn's own.
-->
<AccordionPrimitive.Root bind:ref bind:value={value as never} data-slot="accordion" {...restProps} />
