<script lang="ts">
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import SourceRow from './SourceRow.svelte';
	import { changedLine, newestFirst, tallyLine } from './describe.ts';

	/**
	 * The sources collected so far, newest first, with their live status. The state comes from the
	 * studio object, which fetches it again on every change event, so a source that finishes
	 * reading updates here by itself. With `limit`, only the newest few are shown until the person
	 * asks for all (the start page keeps its two ways in side by side that way; the studio shows a
	 * dozen). The one live region is the tally line: it says which source changed, by name.
	 */
	let { studio, heading = 'Collected', limit }: { studio: Studio; heading?: string; limit?: number } = $props();

	let all = $state(false);
	const sources = $derived(newestFirst(studio.state.sources));
	const shown = $derived(limit && !all ? sources.slice(0, limit) : sources);

	/** What each source was at the last look, to say what changed; not state, it only feeds the line. */
	let before: Map<string, string> | undefined;
	let changed = $state('');
	$effect(() => {
		const now = new Map(studio.state.sources.map((source) => [source.id, source.status]));
		if (before) changed = changedLine(studio.state.sources, before) || changed;
		before = now;
	});
</script>

<section class="grid min-w-0 grid-cols-1 gap-3" aria-labelledby="collected-heading">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h3 id="collected-heading" class="eyebrow text-muted-foreground">{heading}</h3>
		<p class="text-xs text-muted-foreground empty:hidden" role="status">
			{#if sources.length}{changed ? `${changed} ` : ''}{tallyLine(sources)}{/if}
		</p>
	</div>
	{#if sources.length}
		<ul class="grid grid-cols-1 gap-2">
			{#each shown as source (source.id)}
				<SourceRow {studio} {source} />
			{/each}
		</ul>
		{#if shown.length < sources.length || (all && limit && sources.length > limit)}
			<button
				type="button"
				class="w-fit rounded-sm text-sm font-medium underline-offset-4 transition-colors hover:underline"
				aria-expanded={all}
				onclick={() => (all = !all)}
			>
				{all ? 'Show only the newest' : `Show all ${sources.length}`}
			</button>
		{/if}
	{:else}
		<div class="rounded-lg border-(length:--border-width) border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
			Nothing collected yet. The website says the most, so start there; then add whatever else exists:
			guideline PDFs, the logo file, photos, films, font files, texts.
		</div>
	{/if}
</section>
