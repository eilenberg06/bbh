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

<!-- Buttons wrap and sit at the end; on a narrow screen the main action (written last) comes out on top. -->
<div
	bind:this={ref}
	data-slot="dialog-footer"
	class={cn('flex flex-wrap-reverse justify-end gap-2', className)}
	{...restProps}
>
	{@render children?.()}
</div>
