<script lang="ts">
	import type { Snippet } from 'svelte';
	import Theme from '#lib/components/brand/Theme.svelte';
	import type { Look } from '#lib/theme.ts';
	import { cn } from '#lib/utils.ts';
	import type { Ground } from './geometry.ts';

	/**
	 * One of the grounds a logo is shown on, in the brand's own colours whatever mode the page is
	 * in: its light background, its dark background, or the brand colour. The content goes on it.
	 */
	let {
		look,
		ground,
		class: className,
		children
	}: { look: Look; ground: Ground | 'none'; class?: string; children: Snippet } = $props();
</script>

<Theme
	{look}
	mode={ground === 'dark' ? 'dark' : 'light'}
	class={cn(
		'flex items-center justify-center [print-color-adjust:exact]',
		ground === 'brand' ? 'bg-primary text-primary-foreground' : ground === 'none' ? 'bg-muted' : 'bg-background',
		className
	)}
>
	{@render children()}
</Theme>
