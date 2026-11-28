<script lang="ts">
	/*
	 * shadcn's slider on bits-ui, with one or more thumbs. The thumbs are what the keyboard and a
	 * screen reader meet, so they take the names (`thumbLabels`) and the spoken value (`valueText`)
	 * that a `<label>` cannot give them. Corners follow the brand as the switch's do.
	 */
	import { Slider as SliderPrimitive } from 'bits-ui';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		value = $bindable(),
		orientation = 'horizontal',
		thumbLabels = [],
		valueText,
		class: className,
		...restProps
	}: WithoutChildrenOrChild<SliderPrimitive.RootProps> & {
		/** The accessible name of each thumb, in order ("Lowest price", "Highest price"). */
		thumbLabels?: string[];
		/** What a screen reader says for a value ("8 people" rather than "8"). */
		valueText?: (value: number) => string;
	} = $props();
</script>

<!--
	Discriminated unions and destructuring (needed for a bindable) do not get along, so `value` is
	cast to `never`, as in shadcn's own.
-->
<SliderPrimitive.Root
	bind:ref
	bind:value={value as never}
	data-slot="slider"
	{orientation}
	class={cn(
		'group/slider relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col',
		className
	)}
	{...restProps}
>
	{#snippet children({ thumbItems })}
		<span
			data-orientation={orientation}
			data-slot="slider-track"
			class="relative grow overflow-hidden rounded-[calc(var(--radius)*2)] bg-muted data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5"
		>
			<SliderPrimitive.Range
				data-slot="slider-range"
				class="absolute bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full"
			/>
		</span>
		{#each thumbItems as thumb (thumb.index)}
			<SliderPrimitive.Thumb
				data-slot="slider-thumb"
				index={thumb.index}
				aria-label={thumbLabels[thumb.index]}
				aria-valuetext={valueText?.(thumb.value)}
				class="block size-4 shrink-0 rounded-[calc(var(--radius)*2)] border-(length:--border-width) border-primary bg-background shadow-sm ring-ring/50 transition-[color,box-shadow] group-data-[disabled]/slider:pointer-events-none hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden"
			/>
		{/each}
	{/snippet}
</SliderPrimitive.Root>
