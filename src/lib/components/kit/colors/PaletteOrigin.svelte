<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import type { ColourSheet } from './sheet.ts';
	import { kitReason } from '#lib/components/kit/words/words.ts';

	/**
	 * Where the palette came from: read from the brand's own material (with the colours each
	 * source showed), set by the person, or computed from a short recipe around the brand colour.
	 * Then what the server changed to keep text readable.
	 */
	let { sheet, showReason = true }: { sheet: ColourSheet; /** The reason it was picked; for the team only, as it often compares with competitors. */ showReason?: boolean } = $props();

	const HOW = {
		close: 'close to what is usual in the category',
		between: 'between what is usual in the category and something apart',
		apart: 'apart from what is usual in the category'
	};
	const FROM = {
		captured: 'Captured from the brand’s own material',
		person: 'Set by the person',
		generated: 'Worked out from a recipe'
	};
	const recipe = $derived(sheet.recipe);
	// Written beside two other options that are gone: what compares with them is dropped.
	const reasonShown = $derived(kitReason(sheet.reason, { strategy: {} }, true));
	const article = $derived(/^[aeiou]/.test(recipe.harmony) ? 'an' : 'a');
	const percent = (n: number) => `${Math.round(n * 100)}%`;
</script>

<div class="grid gap-6 lg:grid-cols-2">
	<div class="grid content-start gap-3">
		<p class="heading text-lg">{FROM[sheet.origin.from]}</p>
		{#if sheet.origin.note}<p class="text-muted-foreground">{sheet.origin.note}</p>{/if}
		{#if sheet.origin.from === 'captured' && sheet.origin.confidence !== undefined}
			<p class="text-sm text-muted-foreground">How sure the reading is: {percent(sheet.origin.confidence)}.</p>
		{/if}
		<p class="text-muted-foreground">
			{#if sheet.origin.from === 'captured'}The roles a website never shows (dark mode, charts) were completed around it:{:else}Every role was worked out from these decisions:{/if}
			the brand colour <span class="inline-flex items-baseline gap-1 font-mono text-sm text-foreground"><span class="inline-block size-3 self-center rounded-full border border-border" style:background-color={sheet.anchor?.given ?? sheet.brand[0]?.light.hex}></span>{(sheet.anchor?.given ?? recipe.anchor).toUpperCase()}</span>,
			{article} {recipe.harmony} harmony, {recipe.neutral} greys, {HOW[recipe.distance]}.
		</p>
		{#if sheet.reason && showReason}
			<blockquote class="border-s-2 border-primary ps-3">
				{#if sheet.title}<p class="font-medium">{sheet.title}</p>{/if}
				<p class="text-muted-foreground">{reasonShown}</p>
			</blockquote>
		{/if}
		{#if sheet.anchor}
			<p class="text-sm text-muted-foreground">
				The theme uses <span class="font-mono text-foreground">{sheet.anchor.used}</span> for the brand colour, not
				<span class="font-mono text-foreground">{sheet.anchor.given}</span> as given{sheet.adjusted.length ? ': see what was changed.' : '.'}
			</p>
		{/if}
	</div>

	<div class="grid content-start gap-5">
		{#if sheet.adjusted.length}
			<div>
				<p class="eyebrow text-muted-foreground">Changed to keep text readable</p>
				<ul class="mt-2 grid gap-1.5 text-sm">
					{#each sheet.adjusted as line, i (i)}<li class="border-s-2 border-border ps-3">{line}</li>{/each}
				</ul>
			</div>
		{/if}
		{#each sheet.origin.sources as source (source.id)}
			<div>
				<p class="eyebrow text-muted-foreground">Seen in {source.name}</p>
				{#if source.colors.length}
					<div class="mt-2 flex flex-wrap gap-2">
						{#each source.colors as seen, i (seen.hex + i)}
							<CopyButton text={seen.hex} class="flex items-center gap-2 rounded-md border border-border bg-card py-1 ps-1 pe-2 text-card-foreground transition-colors hover:bg-accent hover:text-accent-foreground">
								{#snippet children(copied)}
									<span class="size-6 shrink-0 rounded-sm border border-border [print-color-adjust:exact]" style:background-color={seen.hex}></span>
									<span class="grid text-start">
										<span class="font-mono text-[11px]" aria-live="polite">{copied ? 'Copied' : seen.hex}</span>
										<span class="max-w-40 truncate text-[11px] text-muted-foreground" title={seen.where}>{seen.name ?? seen.where}{seen.share ? ` · ${percent(seen.share)}` : ''}</span>
									</span>
								{/snippet}
							</CopyButton>
						{/each}
					</div>
				{:else}
					<p class="mt-1 text-sm text-muted-foreground">No colours were read from it.</p>
				{/if}
			</div>
		{/each}
		{#if !sheet.adjusted.length && !sheet.origin.sources.length}
			<p class="text-sm text-muted-foreground">Nothing was changed for readability: the colours are as the recipe made them.</p>
		{/if}
	</div>
</div>
