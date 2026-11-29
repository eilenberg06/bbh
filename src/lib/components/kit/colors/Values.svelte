<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { cn } from '#lib/utils.ts';
	import type { Formats } from './sheet.ts';

	/** One colour's values, one per line, each copying itself on click. `only` limits which formats are listed. */
	let { formats, only, class: className }: { formats: Formats; only?: (keyof Formats)[]; class?: string } = $props();

	const NAMES: [keyof Formats, string][] = [
		['hex', 'HEX'],
		['rgb', 'RGB'],
		['hsl', 'HSL'],
		['oklch', 'OKLCH'],
		['cmyk', 'CMYK']
	];
	const shown = $derived(only ? NAMES.filter(([key]) => only.includes(key)) : NAMES);
</script>

<div class={cn('grid', className)}>
	{#each shown as [key, label] (key)}
		<CopyButton
			text={formats[key]}
			class="group flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 rounded-md px-2 py-1 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2"
		>
			{#snippet children(copied)}
				<span class="eyebrow shrink-0 text-muted-foreground group-hover:text-accent-foreground">{label}{#if key === 'cmyk'}<span aria-hidden="true">*</span>{/if}</span>
				<span class="ms-auto min-w-0 text-end font-mono text-xs" aria-live="polite">{copied ? 'Copied' : formats[key]}</span>
			{/snippet}
		</CopyButton>
	{/each}
</div>
