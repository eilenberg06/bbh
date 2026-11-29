<script lang="ts">
	import type { Draft } from '#lib/brand.ts';
	import type { Source } from '#lib/intake.ts';
	import CopyButton from '../CopyButton.svelte';
	import { ownGround, pictureColors } from './media.ts';
	import Origin from './Origin.svelte';

	/** The imagery style in words: the sentence large, its attributes as a numbered list, the colours pictures sit in. */
	let { draft, sources, published = false }: { draft: Draft; sources: Source[]; published?: boolean } = $props();

	const imagery = $derived(draft.chosen.imagery!);
	const colors = $derived(pictureColors(draft));
	const swatches = $derived(
		colors
			? [
					// A style that names its own ground keeps it: the page colour is not offered as a second one.
					...(ownGround(imagery) ? [] : [{ name: 'Ground', hex: colors.ground }]),
					{ name: 'Darks', hex: colors.ink },
					{ name: 'Accent, once', hex: colors.accent }
				]
			: []
	);
</script>

<div class="grid gap-8 lg:grid-cols-[3fr_2fr] lg:gap-12">
	<div class="grid content-start gap-5">
		<p lang={draft.language} class="heading text-2xl/[1.25] sm:text-3xl/[1.2]">{imagery.summary}</p>
		<Origin {draft} area="imagery" {sources} {published} />
	</div>
	<div class="grid content-start gap-6">
		{#if imagery.attributes.length}
			<ol lang={draft.language} class="grid">
				{#each imagery.attributes as attribute, i (i)}
					<li class="flex items-baseline gap-3 border-t border-border py-2.5">
						<span class="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
						{attribute}
					</li>
				{/each}
			</ol>
		{/if}
		{#if swatches.length}
			<div>
				<p class="eyebrow mb-2 text-muted-foreground">Colours in the picture</p>
				<div class="grid grid-cols-3 gap-2">
					{#each swatches as swatch (swatch.name)}
						<CopyButton text={swatch.hex} class="group grid gap-1.5">
							{#snippet children(copied)}
								<span class="block h-12 rounded-md border-(length:--border-width) border-border [print-color-adjust:exact]" style:background-color={swatch.hex}></span>
								<span class="text-xs font-medium">{swatch.name}</span>
								<span class="font-mono text-[11px] text-muted-foreground">{copied ? 'Copied' : swatch.hex}</span>
							{/snippet}
						</CopyButton>
					{/each}
				</div>
			</div>
		{/if}
	</div>
</div>
