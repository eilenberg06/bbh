<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.ts';

	/** The place of a section that has nothing to show yet. Part of the page, not of the brand. */
	let { label, class: className, children }: { label: string; class?: string; children: Snippet } = $props();
</script>

<section class={cn('rounded-[10px] border border-dashed border-border px-5 py-4 sm:px-7', className)}>
	<h2 class="eyebrow text-muted-foreground">{label}</h2>
	<p class="mt-1 text-sm text-muted-foreground">{@render children()}</p>
</section>
