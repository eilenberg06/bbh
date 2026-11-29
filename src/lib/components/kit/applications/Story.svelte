<script lang="ts">
	import Icon from './Icon.svelte';
	import Lockup from './Lockup.svelte';
	import { buttonRadiusAt, radiusAt, stepFor, typeAt, type Brand } from './applications.ts';

	/**
	 * A full-screen story, 1080 by 1920, on the page's ground: the sign, the promise and what it
	 * means, then a picture of the brand's own or, without one, the points it stands on as numbered
	 * cards, and the one action at the foot where a thumb reaches it. The top and bottom 250 px stay
	 * calm, since the apps put their own bars there.
	 */
	let { brand }: { brand: Brand } = $props();

	const BASE = 40;
	const u = BASE / 16;
	const t = (id: string) => typeAt(brand.scale, id, BASE);
	const words = $derived(brand.words);
	const picture = $derived(brand.pictures[0]);
	const points = $derived(words.points.slice(0, 3));
</script>

<div class="flex h-full w-full flex-col overflow-hidden bg-background px-[96px] pt-[170px] pb-[190px] text-foreground">
	<Lockup {brand} height={72} nameStyle={t('h3')} maxWidth={560} />
	<p class="mt-16 line-clamp-4" style={t(stepFor(words.headline, ['h1', 'h2'], [30]))}>{words.headline}</p>
	{#if words.body && (picture || points.length < 3)}
		<p class="mt-8 line-clamp-4 text-muted-foreground" style={t('body')}>{words.body}</p>
	{/if}

	<!-- Cards that do not fit are left out whole rather than running under the button. -->
	<div class="mt-14 flex min-h-0 flex-1 flex-col flex-wrap gap-x-[200px] gap-y-7 overflow-hidden">
		{#if picture}
			<img src={picture.src} alt={picture.alt} class="min-h-0 w-full flex-1 object-cover" style:border-radius={radiusAt(u, 1.8)} />
		{:else}
			{#each points as point, i (i)}
				<div
					class="flex w-full shrink-0 gap-9 border-(length:--border-width) border-border bg-card px-12 py-10 text-card-foreground shadow-md"
					style:border-radius={radiusAt(u, 1.4)}
				>
					<span class="shrink-0 text-primary tabular-nums" style={t('h3')}>{String(i + 1).padStart(2, '0')}</span>
					<span class="min-w-0">
						{#if point.title}<span class="block" style={t('h3')}>{point.title}</span>{/if}
						<span class="block {point.title ? 'mt-3 line-clamp-2 text-muted-foreground' : 'line-clamp-3'}" style={t(point.title ? 'small' : 'h4')}
							>{point.text}</span
						>
					</span>
				</div>
			{/each}
		{/if}
	</div>

	<div class="mt-14 flex shrink-0 flex-col items-center gap-7">
		<span
			class="inline-flex h-[124px] w-full items-center justify-center gap-5 bg-primary px-12 text-primary-foreground shadow-lg"
			style="{t('body')};font-weight:500"
			style:border-radius={buttonRadiusAt(u)}>{words.button}<Icon name="arrow" size={44} /></span
		>
		{#if words.domain}<span class="text-muted-foreground" style={t('small')}>{words.domain}</span>{/if}
	</div>
</div>
