<script lang="ts">
	import Icon from './Icon.svelte';
	import Lockup from './Lockup.svelte';
	import { buttonRadiusAt, radiusAt, stepFor, typeAt, type Brand } from './applications.ts';

	/**
	 * The first screen of the brand's website, 1440 by 900: the sign and the one action in the bar,
	 * the promise at display size with what it means and the button, a picture of the brand's own
	 * (or, without one, the brand colour carrying the mark and the first thing it stands on), and
	 * the points it stands on along the bottom.
	 */
	let { brand }: { brand: Brand } = $props();

	const BASE = 18;
	const u = BASE / 16;
	const t = (id: string) => typeAt(brand.scale, id, BASE);
	const words = $derived(brand.words);
	const picture = $derived(brand.pictures[0]);
	const eyebrow = $derived(
		words.tagline ?? (words.points.some((point) => point.title) ? words.points.flatMap((point) => point.title ?? []).slice(0, 3).join(' · ') : undefined)
	);
	const headlineStep = $derived(stepFor(words.headline, ['display', 'h1', 'h2'], [36, 64]));
	// The card on the colour field carries the first point; the strip below the rest, so nothing is said twice.
	const featured = $derived(picture ? undefined : words.points[0]);
	const strip = $derived((featured ? words.points.slice(1) : words.points).slice(0, 3));
</script>

<div class="flex h-full w-full flex-col overflow-hidden bg-background text-foreground">
	<header class="flex h-[88px] shrink-0 items-center justify-between border-b border-border px-[72px]">
		<Lockup {brand} height={34} nameStyle={t('h4')} maxWidth={260} />
		<div class="flex items-center gap-8">
			{#if words.domain}<span class="text-muted-foreground" style={t('small')}>{words.domain}</span>{/if}
			<span
				class="inline-flex h-11 items-center bg-primary px-5 text-primary-foreground shadow-sm"
				style="{t('small')};font-weight:500"
				style:border-radius={buttonRadiusAt(u)}>{words.button}</span
			>
		</div>
	</header>

	<div class="grid min-h-0 flex-1 grid-cols-[1.08fr_1fr] gap-[72px] px-[72px] pt-[64px] pb-[56px]">
		<div class="flex min-w-0 flex-col justify-center">
			{#if eyebrow}
				<p class="flex items-center gap-3 text-primary" style="{t('small')};font-weight:500">
					<span class="h-[2px] w-8 shrink-0 bg-primary" style:border-radius="1px"></span>{eyebrow}
				</p>
			{/if}
			<h1 class="mt-6 text-foreground" style={t(headlineStep)}>{words.headline}</h1>
			{#if words.body}
				<p class="mt-6 line-clamp-4 max-w-[34em] text-muted-foreground" style={t('lead')}>{words.body}</p>
			{/if}
			<div class="mt-10 flex items-center gap-4">
				<span
					class="inline-flex h-14 items-center gap-3 bg-primary px-8 text-primary-foreground shadow-md"
					style="{t('body')};font-weight:500"
					style:border-radius={buttonRadiusAt(u)}
					>{words.button}<Icon name="arrow" size={20} /></span
				>
			</div>
		</div>

		<div class="relative min-h-0 overflow-hidden" style:border-radius={radiusAt(u, 1.8)}>
			{#if picture}
				<img src={picture.src} alt={picture.alt} class="absolute inset-0 size-full object-cover" />
			{:else}
				<div class="absolute inset-0 bg-primary"></div>
				<div class="absolute inset-x-0 top-0 bottom-[34%] flex items-center justify-center px-16">
					{#if brand.logos}
						<Lockup {brand} on="brand" height={brand.logos.named ? 96 : 210} nameStyle="" maxWidth={460} withName={false} />
					{:else}
						<span class="text-primary-foreground" style={t('display')}>{brand.name}</span>
					{/if}
				</div>
				{#if featured}
					<div
						class="absolute right-10 bottom-10 left-10 border-(length:--border-width) border-border bg-card p-7 text-card-foreground shadow-lg"
						style:border-radius={radiusAt(u, 1.4)}
					>
						{#if featured.title}<p style={t('h4')}>{featured.title}</p>{/if}
						<p class="line-clamp-3 {featured.title ? 'mt-2 text-muted-foreground' : ''}" style={featured.title ? t('body') : t('h4')}>{featured.text}</p>
					</div>
				{/if}
			{/if}
		</div>
	</div>

	{#if strip.length}
		<div class="grid shrink-0 gap-12 px-[72px] pb-[56px]" style:grid-template-columns="repeat({strip.length}, minmax(0, 1fr))">
			{#each strip as point, i (i)}
				<div class="border-t-2 border-primary pt-5">
					{#if point.title}<p style={t('h4')}>{point.title}</p>{/if}
					<p class="line-clamp-2 {point.title ? 'mt-1.5 text-muted-foreground' : ''}" style={t(point.title ? 'small' : 'h4')}>{point.text}</p>
				</div>
			{/each}
		</div>
	{/if}
</div>
