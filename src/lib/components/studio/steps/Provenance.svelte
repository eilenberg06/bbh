<script lang="ts">
	import FileSearch from '@lucide/svelte/icons/file-search';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import type { Provenance } from './describe.ts';

	/**
	 * Where an option or a decision came from: a badge ("As on your site", "Our proposal"), and for
	 * a reading of the brand's material what was seen, in which sources, and how sure the reading
	 * is. `detail` shows the second part; the badge alone fits a card's header.
	 */
	let { provenance, detail = false }: { provenance: Provenance; detail?: boolean } = $props();
</script>

{#if !detail}
	<span
		class={[
			'inline-flex shrink-0 items-center gap-1 rounded-full border-(length:--border-width) px-2 py-0.5 text-xs font-medium',
			provenance.captured ? 'border-transparent bg-primary text-primary-foreground' : 'border-border text-muted-foreground'
		]}
	>
		{#if provenance.captured}
			<FileSearch class="size-3" aria-hidden="true" />
		{:else if provenance.badge === 'Your own'}
			<PenLine class="size-3" aria-hidden="true" />
		{:else}
			<Sparkles class="size-3" aria-hidden="true" />
		{/if}
		{provenance.badge}
	</span>
{:else if provenance.captured}
	<div class="grid gap-1.5 rounded-md bg-muted px-3 py-2.5 text-sm text-foreground">
		{#if provenance.note}<p class="text-pretty">{provenance.note}</p>{/if}
		<p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
			{#if provenance.sources.length}<span>Read from {provenance.sources.join(', ')}</span>{/if}
			{#if provenance.confidence !== undefined}
				<span class="inline-flex items-center gap-1.5">
					<span class="relative h-1.5 w-12 overflow-hidden rounded-full bg-border" aria-hidden="true">
						<span class="absolute inset-y-0 start-0 rounded-full bg-primary" style:width="{provenance.confidence}%"></span>
					</span>
					{provenance.confidence}% sure
				</span>
			{/if}
		</p>
		{#if provenance.unsure}
			<p class="text-xs font-medium">Not sure enough to stand on its own: look at it before you take it.</p>
		{/if}
	</div>
{/if}
