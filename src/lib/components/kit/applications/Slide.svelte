<script lang="ts">
	import Lockup from './Lockup.svelte';
	import { stepFor, typeAt, type Brand } from './applications.ts';

	/**
	 * A slide of the brand's deck, 1920 by 1080: the promise at display size with what it means on
	 * the left, and on the right a picture of the brand's own or the points it stands on, numbered
	 * in the brand colour on the quiet ground. The sign and the page number sit in the foot, where
	 * every slide of the deck has them.
	 */
	let { brand }: { brand: Brand } = $props();

	const BASE = 28;
	const t = (id: string) => typeAt(brand.scale, id, BASE);
	const words = $derived(brand.words);
	const picture = $derived(brand.pictures[0]);
	const points = $derived(words.points.slice(0, 3));
	const side = $derived(Boolean(picture || points.length));
</script>

<div class="grid h-full w-full overflow-hidden bg-background text-foreground" style:grid-template-columns={side ? '1.12fr 1fr' : '1fr'}>
	<div class="flex min-w-0 flex-col px-[120px] pt-[112px] pb-[80px]">
		<div class="flex items-center gap-5 text-muted-foreground" style="{t('small')};font-weight:500">
			<span class="h-[6px] w-16 bg-primary" style:border-radius="3px"></span>
			{words.tagline ?? brand.name}
		</div>
		<div class="flex min-h-0 flex-1 flex-col justify-center">
			<h1 class="line-clamp-4" style={t(stepFor(words.headline, ['display', 'h1', 'h2'], [34, 60]))}>{words.headline}</h1>
			{#if words.body}<p class="mt-10 line-clamp-4 max-w-[30em] text-muted-foreground" style={t('lead')}>{words.body}</p>{/if}
		</div>
		<div class="flex items-center justify-between border-t-(length:--border-width) border-border pt-9">
			<Lockup {brand} height={44} nameStyle={t('h4')} maxWidth={320} />
			<span class="text-muted-foreground tabular-nums" style={t('code')}>{words.domain ? `${words.domain}  ·  ` : ''}01</span>
		</div>
	</div>

	{#if picture}
		<img src={picture.src} alt={picture.alt} class="size-full object-cover" />
	{:else if points.length}
		<div class="flex flex-col justify-center bg-secondary px-[104px] text-secondary-foreground">
			{#each points as point, i (i)}
				<div class="flex gap-10 py-11 {i ? 'border-t-(length:--border-width) border-border' : ''}">
					<span class="w-[2.2em] shrink-0 text-primary tabular-nums" style={t('h2')}>{String(i + 1).padStart(2, '0')}</span>
					<span class="min-w-0 pt-1">
						{#if point.title}<span class="block" style={t('h3')}>{point.title}</span>{/if}
						<span class="line-clamp-3 block {point.title ? 'mt-3 opacity-75' : ''}" style={t(point.title ? 'body' : 'h4')}>{point.text}</span>
					</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
