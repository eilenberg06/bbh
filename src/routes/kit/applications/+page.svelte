<script lang="ts">
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import Frame from '#lib/components/kit/applications/Frame.svelte';
	import Piece from '#lib/components/kit/applications/Piece.svelte';
	import {
		applicationOf,
		logosOf,
		picturesOf,
		pixels,
		pngFile,
		signatureHtml,
		slug,
		wordsOf,
		type Application,
		type Brand
	} from '#lib/components/kit/applications/applications.ts';
	import { typeScale } from '#lib/components/kit/typography/scale.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { lookOf } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Applications page: the brand at work in eight pieces a team makes first (a landing
	 * page, a product card, an app screen, an email signature, a square post, a story, a slide and a
	 * business card), each built in HTML and CSS from the brand's tokens, type scale, logo, pictures
	 * and words, at its real size and scaled to fit, each downloadable as a PNG at that size.
	 *
	 * With `?only=<name>` the page is one piece and nothing else, at 1:1: that is what the PNG
	 * exporter (`exports/formats/applications.ts`) opens in a browser and photographs.
	 */
	let { data }: PageProps = $props();

	const only = $derived(page.url.searchParams.get('only'));
	const real = $derived(new Set(data.pictures.map((src) => at(src))));
	const draft = $derived(data.draft);
	const look = $derived(lookOf(draft));
	const brand = $derived<Brand | null>(
		draft
			? {
					name: draft.name,
					words: wordsOf(draft, data.sources),
					logos: logosOf(data.logo, data.exports, look, data.mode, data.shape, at, data.frameLogo),
					// Only the images that are real pictures (judged on the server); the rest are glows and washes.
					pictures: picturesOf(data.sources, at).filter((picture) => real.has(picture.src)),
					scale: typeScale(look.fonts),
					look,
					mode: data.mode
				}
			: null
	);

	const GROUPS: { id: string; title: string; note: string; rows: string[][] }[] = [
		{
			id: 'web',
			title: 'On the web',
			note: 'The website, the app and the signature under every email.',
			rows: [['landing'], ['product', 'app-screen'], ['email-signature']]
		},
		{ id: 'social', title: 'On social media', note: 'A square post and a full-screen story.', rows: [['post', 'story']] },
		{
			id: 'print',
			title: 'In presentations and print',
			note: 'A slide of the deck, and the business card front and back, ready for the printer.',
			rows: [['slide'], ['business-card', 'business-card-back']]
		}
	];

	/** The PNG of a piece in the open mode, if the exporter lists it. */
	function download(app: Application) {
		const entry = data.exports.find((entry) => entry.file === pngFile(app.name));
		if (!entry || entry.unavailable) return undefined;
		return { href: at(`/brand/export/${pngFile(app.name, data.mode)}`), file: `${slug(draft?.name ?? 'brand')}-${app.name}${data.mode === 'dark' ? '-dark' : ''}.png` };
	}

	const pngWhy = $derived(data.exports.find((entry) => entry.file === pngFile('landing'))?.unavailable);

	/** Where the words came from, said once for the whole page. */
	const wordsFrom = $derived.by(() => {
		if (!draft) return '';
		if (draft.chosen.voice) return 'The words are the samples of the brand’s voice';
		if (data.sources.some((source) => source.extract?.facts?.tagline || source.extract?.facts?.description))
			return 'The words are taken from the brand’s own material until its voice is decided';
		return 'The words come from the brand’s strategy until its voice is decided';
	});

	const logoPng = $derived(data.exports.find((entry) => entry.file === 'logo.png' && !entry.unavailable));
	const signature = $derived(
		brand
			? signatureHtml({
					name: brand.name,
					words: brand.words,
					look,
					logoUrl: logoPng ? `${data.origin}${at(logoPng.href)}` : undefined,
					named: Boolean(brand.logos?.named)
				})
			: ''
	);

	const COLUMNS: Record<string, string> = {
		'product,app-screen': 'sm:grid-cols-[420fr_300fr]',
		'post,story': 'sm:grid-cols-[560fr_320fr]',
		'business-card,business-card-back': 'sm:grid-cols-2'
	};
</script>

<svelte:head>
	<title>Applications · {draft?.name ?? 'Brand'} brand</title>
</svelte:head>

{#if only}
	{@const app = applicationOf(only)}
	{#if app && brand}
		<div data-application={app.name} lang={draft?.language} class="overflow-hidden" style:width="{app.width}px" style:height="{app.height}px">
			<Piece name={app.name} {brand} />
		</div>
	{:else}
		<p class="p-8 text-muted-foreground">{brand ? `There is no piece called “${only}”.` : 'No brand has been started yet.'}</p>
	{/if}
{:else}
	<PageHeader
		eyebrow="Build"
		title="Applications"
		lead={draft
			? `${draft.name} at work: the first things a team makes, each drawn from the brand’s tokens, type, logo and words at its real size, ready to download.`
			: 'The brand at work: a landing page, a post, a slide, a card.'}
	/>

	{#if !brand || !draft}
		<div class="rounded-lg border border-dashed border-border bg-card p-8 text-card-foreground">
			<h2 class="heading text-2xl">No brand yet</h2>
			<p class="mt-2 max-w-xl text-muted-foreground">
				Once a brand is started, this page shows it at work: a landing page, a product card, an app screen, an email signature, a
				post, a story, a slide and a business card.
			</p>
			<Button href={at('/start')} class="no-print mt-5">Start a brand</Button>
		</div>
	{:else}
		<p class="-mt-4 mb-12 max-w-2xl text-sm text-muted-foreground">
			Headings in {look.fonts.heading.family}, text in {look.fonts.body.family}, on the type scale of the Typography page; the colours,
			radius, surface and logo of this kit. {wordsFrom}{brand.pictures.length ? ', the pictures are the brand’s own' : ''}.
			{#if !data.logo}Without a chosen logo the name stands in its place.{/if}
			{#if pngWhy}PNG downloads are not available yet: {pngWhy}.{/if}
		</p>

		{#each GROUPS as group (group.id)}
			<Section id={group.id} title={group.title} note={group.note}>
				<div class="grid gap-12">
					{#each group.rows as row (row.join())}
						<div class="grid items-start gap-8 {COLUMNS[row.join()] ?? ''}">
							{#each row as name (name)}
								{@const app = applicationOf(name)!}
								{@const png = download(app)}
								{@const size = pixels(app)}
								<figure class="grid min-w-0 break-inside-avoid content-start gap-4">
									<Frame {app} label="{app.title} of {draft.name}">
										<!-- The piece is the brand's own words, in its language where it is known. -->
										<div lang={draft.language} class="contents"><Piece {name} {brand} /></div>
									</Frame>
									<figcaption class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3" style:max-width="{app.shown}px">
										<div class="min-w-0">
											<p class="font-medium">{app.title}</p>
											<p class="mt-0.5 text-sm text-muted-foreground">{app.what}</p>
											<p class="mt-1 font-mono text-xs text-muted-foreground">{app.size} · PNG {size.width} × {size.height}</p>
										</div>
										<div class="no-print flex shrink-0 items-center gap-2">
											{#if name === 'email-signature' && signature}
												<CopyButton text={signature} label="Copy HTML" what="the email signature" class="h-8 px-3 text-sm" />
											{/if}
											{#if png}
												<Button href={png.href} download={png.file} variant="outline" size="sm">PNG<span class="sr-only"> of the {app.title.toLowerCase()}</span></Button>
											{/if}
										</div>
									</figcaption>
								</figure>
							{/each}
						</div>
					{/each}
				</div>
			</Section>
		{/each}
	{/if}
{/if}
