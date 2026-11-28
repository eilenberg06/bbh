<script lang="ts">
	/*
	 * The keys of a line's shortcut, at its end. Only what it says: a menu does not make the keys
	 * work, the page has to. Hidden from screen readers, which give `aria-keyshortcuts` instead.
	 */
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, children, ...restProps }: WithElementRef<HTMLAttributes<HTMLSpanElement>> = $props();
</script>

<span
	bind:this={ref}
	data-slot="menubar-shortcut"
	aria-hidden="true"
	class={cn('ms-auto ps-4 text-xs tracking-widest text-muted-foreground', className)}
	{...restProps}
>
	{@render children?.()}
</span>
