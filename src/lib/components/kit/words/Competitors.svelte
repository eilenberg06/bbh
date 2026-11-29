<script lang="ts">
	import type { Competitor } from '#lib/brand.ts';
	import { competitorColors } from './words.ts';

	/**
	 * The brand among the ones it is compared with: the brand itself first, in its own colours,
	 * then each competitor with the colours it is known by (drawn where the words name a colour),
	 * what sets it apart, so the difference can be seen as well as read.
	 */
	let {
		name,
		competitors,
		anchor
	}: {
		name: string;
		competitors: Competitor[];
		/** The brand colour as hex, once colours are decided. */
		anchor?: string;
	} = $props();

	const rows = $derived(competitors.map((competitor) => ({ ...competitor, swatches: competitorColors(competitor.colors) })));
</script>

{#snippet chip(classes: string, title: string)}
	<span class="size-6 shrink-0 rounded-full border border-border [print-color-adjust:exact] {classes}" {title}></span>
{/snippet}

<ol class="grid">
	<li class="grid gap-x-8 gap-y-2 border-t-2 border-foreground py-5 break-inside-avoid @3xl:grid-cols-[minmax(0,13rem)_minmax(0,14rem)_minmax(0,1fr)]">
		<p class="heading text-xl/7">{name}</p>
		<div class="flex flex-wrap items-center gap-2">
			{#if anchor}
				<span class="flex -space-x-1.5">
					{@render chip('bg-primary', 'Brand colour')}
					{@render chip('bg-accent', 'Accent')}
					{@render chip('bg-foreground', 'Text')}
					{@render chip('bg-background', 'Background')}
				</span>
				<span class="font-mono text-xs text-muted-foreground">{anchor.toUpperCase()}</span>
			{:else}
				<span class="text-sm text-muted-foreground italic">Colours not decided yet</span>
			{/if}
		</div>
		<p class="text-sm/6 text-muted-foreground @3xl:pt-0.5">This brand</p>
	</li>
	{#each rows as { name: other, colors, note, swatches }, i (i)}
		<li class="grid gap-x-8 gap-y-2 border-t border-border py-5 break-inside-avoid @3xl:grid-cols-[minmax(0,13rem)_minmax(0,14rem)_minmax(0,1fr)]">
			<p class="heading text-xl/7">{other}</p>
			<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
				{#if swatches.some((swatch) => swatch.hex)}
					<span class="flex -space-x-1.5" aria-hidden="true">
						{#each swatches.filter((swatch) => swatch.hex) as swatch, j (j)}
							<span class="size-6 shrink-0 rounded-full border border-border [print-color-adjust:exact]" style:background-color={swatch.hex} title={swatch.label}></span>
						{/each}
					</span>
				{/if}
				<span class="text-sm/6 text-muted-foreground">{colors || 'No colours named'}</span>
			</div>
			<p class="max-w-[62ch] text-base/7 text-pretty">{note}</p>
		</li>
	{/each}
</ol>
