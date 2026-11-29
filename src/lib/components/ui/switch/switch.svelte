<script lang="ts">
	/*
	 * shadcn's switch on bits-ui. Its corners follow the brand: any rounded brand gets the usual pill
	 * (twice the radius is more than half the height), a square brand a square switch.
	 * Off, the track is the muted text colour, faint: a pale brand's input border would hide it.
	 */
	import { Switch as SwitchPrimitive } from 'bits-ui';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		checked = $bindable(false),
		...restProps
	}: WithoutChildrenOrChild<SwitchPrimitive.RootProps> = $props();
</script>

<SwitchPrimitive.Root
	bind:ref
	bind:checked
	data-slot="switch"
	class={cn(
		'peer inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-[calc(var(--radius)*2)] border-(length:--border-width) border-transparent shadow-xs transition-all outline-none',
		'data-[state=checked]:bg-primary data-[state=unchecked]:bg-muted-foreground/35',
		'enabled:data-[state=checked]:hover:bg-primary/90 enabled:data-[state=unchecked]:hover:bg-muted-foreground/50',
		'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:ring-ring',
		'disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
	{...restProps}
>
	<SwitchPrimitive.Thumb
		data-slot="switch-thumb"
		class="pointer-events-none block size-[calc(1.15rem-2*var(--border-width))] rounded-[calc(var(--radius)*2)] bg-background shadow-xs ring-0 transition-transform data-[state=checked]:translate-x-[0.85rem] data-[state=unchecked]:translate-x-0 rtl:data-[state=checked]:-translate-x-[0.85rem] dark:data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground"
	/>
	<!--
		The thumb fills the track's height inside the brand's border, whatever its width, so it always
		travels the same distance: the track's width less its height.
	-->
</SwitchPrimitive.Root>
