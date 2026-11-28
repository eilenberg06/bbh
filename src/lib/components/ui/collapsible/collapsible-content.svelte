<script lang="ts">
	/*
	 * What a collapsible shows and hides. Unlike shadcn's bare one it grows and shrinks at the
	 * brand's speed and curve, like the accordion; without motion it appears at once.
	 */
	import { Collapsible as CollapsiblePrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: CollapsiblePrimitive.ContentProps = $props();
</script>

<CollapsiblePrimitive.Content
	bind:ref
	data-slot="collapsible-content"
	class={cn(
		'overflow-hidden duration-(--duration) ease-brand motion-safe:data-[state=closed]:animate-collapsible-up motion-safe:data-[state=open]:animate-collapsible-down',
		className
	)}
	{...restProps}
/>
