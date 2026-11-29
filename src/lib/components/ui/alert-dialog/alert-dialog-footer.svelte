<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<!-- As in the dialog: the buttons sit at the end and wrap with the action (written last) on top. -->
<div
	bind:this={ref}
	data-slot="alert-dialog-footer"
	class={cn('flex flex-wrap-reverse justify-end gap-2', className)}
	{...restProps}
>
	{@render children?.()}
</div>
