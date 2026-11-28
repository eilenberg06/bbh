<script lang="ts">
	/* A tab's panel. It fades in when its tab is chosen, at the brand's speed; without motion it just appears. */
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: TabsPrimitive.ContentProps = $props();
</script>

<TabsPrimitive.Content
	bind:ref
	data-slot="tabs-content"
	class={cn(
		'min-w-0 flex-1 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 duration-(--duration) ease-brand motion-safe:data-[state=active]:animate-in motion-safe:data-[state=active]:fade-in-0',
		className
	)}
	{...restProps}
/>
