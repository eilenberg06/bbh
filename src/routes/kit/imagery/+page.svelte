<script lang="ts">
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import { at } from '#lib/at.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import BriefCard from '#lib/components/kit/media/BriefCard.svelte';
	import Gallery from '#lib/components/kit/media/Gallery.svelte';
	import ImageryStyle from '#lib/components/kit/media/ImageryStyle.svelte';
	import PromptCard from '#lib/components/kit/media/PromptCard.svelte';
	import { mediaOf } from '#lib/components/kit/media/media.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Imagery page: the style in words, how to ask an image model or a photographer for
	 * new pictures, and the pictures and films the brand already has in its sources. A brand with
	 * no pictures yet gets the brief and the prompt as the page's main part, not an empty gallery.
	 */
	let { data }: PageProps = $props();

	const media = $derived(mediaOf(data.sources));
	const pictures = $derived(media.filter((item) => item.kind === 'image').length);
	const films = $derived(media.length - pictures);
	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	const found = $derived(
		[pictures && count(pictures, 'picture', 'pictures'), films && count(films, 'film', 'films')].filter(Boolean).join(' and ')
	);
	const generated = $derived(media.filter((item) => item.generated).length);
	const studio = $derived(at('/studio?view=imagery'));
	const team = useTeam();
</script>

{#if data.draft}
	{@const draft = data.draft}
	{@const imagery = draft.chosen.imagery}
	<PageHeader
		eyebrow="Brand"
		title="Imagery"
		lead={`What ${draft.name}’s pictures look like, how to ask for new ones, and the pictures and films the brand already has.`}
	/>

	<Section id="style" title="The style" note={imagery ? undefined : 'Not decided yet.'}>
		{#if imagery}
			<ImageryStyle {draft} sources={data.sources} published={Boolean(data.published)} />
		{:else}
			<div class="grid gap-3 rounded-xl border-(length:--border-width) border-dashed border-border p-6 sm:p-8">
				<p class="heading text-xl">The imagery style is the step after the voice.</p>
				<p class="max-w-prose text-muted-foreground">
					Once it is decided, it is described here in a sentence and its attributes, with a prompt for an image model and a brief
					for a photographer made from it.
				</p>
				{#if team()}<div><Button href={studio} variant="outline">Decide it in the studio</Button></div>{/if}
			</div>
		{/if}
	</Section>

	{#if media.length}
		<Section
			id="pictures"
			title="Pictures and films"
			note={`${found[0].toUpperCase()}${found.slice(1)} from the brand’s sources${generated ? `; ${generated === media.length ? (generated === 1 ? 'it was' : 'all were') : `${generated} of them were`} generated in the imagery style, as a first set until the brand has photographs of its own` : ''}. Open one to see it large; each downloads as the file it is.`}
		>
			<Gallery items={media} />
		</Section>
	{/if}

	{#if imagery}
		<Section
			id="new-pictures"
			title="Asking for new pictures"
			note={media.length
				? 'Hand these on, so new pictures match the ones above.'
				: `${draft.name} has no pictures of its own yet. These two describe them, so the first ones come out on brand.`}
		>
			<div class="grid items-start gap-5 lg:grid-cols-2">
				<PromptCard {draft} />
				<BriefCard {draft} />
			</div>
		</Section>
	{/if}

	<!-- An empty gallery tells the public nothing; the team learns where pictures come from. -->
	{#if !media.length && team()}
		<Section id="pictures" title="Pictures and films">
			<div class="flex flex-wrap items-center gap-4 rounded-xl bg-muted/60 p-5 sm:p-6">
				<span class="grid size-11 shrink-0 place-items-center rounded-full bg-background text-muted-foreground shadow-sm"><ImagePlus class="size-5" /></span>
				<p class="min-w-0 flex-1 basis-64 text-sm/6 text-muted-foreground">
					Photos and films added as sources show up here, each to download, and so do the pictures found on the brand’s website or in its PDFs.
				</p>
				{#if team()}<Button href={studio} variant="outline" class="no-print">Add pictures in the studio</Button>{/if}
			</div>
		</Section>
	{/if}
{:else}
	<PageHeader eyebrow="Brand" title="Imagery" lead="What the brand’s pictures look like, how to ask for new ones, and the pictures and films it already has." />
	<Missing title="No brand has been started yet." view="start" tool="start_brand">This page fills in as the brand is decided.</Missing>
{/if}
