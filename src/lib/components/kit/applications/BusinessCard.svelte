<script lang="ts">
	import Lockup from './Lockup.svelte';
	import { MM, PT, typeAt, type Brand } from './applications.ts';

	/**
	 * The business card, 85 by 55 mm, laid out in millimetres and set in points as a printer reads
	 * it (both counted in dots at 300 dpi). Front: the sign, centred on the brand colour. Back: the sign small, the brand's line, what
	 * it stands on and its website, with a band of the brand colour along the edge. Text keeps 5 mm
	 * from the cut.
	 */
	let { brand, side }: { brand: Brand; side: 'front' | 'back' } = $props();

	// Running text at 7.5 pt; the scale's steps keep the brand's ratio above it.
	const BASE = 7.5 * PT;
	const t = (id: string) => typeAt(brand.scale, id, BASE);
	const words = $derived(brand.words);
	const line = $derived(words.tagline ?? words.headline);
	const titles = $derived(words.points.flatMap((point) => point.title ?? []).slice(0, 4));
</script>

{#if side === 'front'}
	<div class="flex h-full w-full items-center justify-center overflow-hidden bg-primary text-primary-foreground" style:padding="{8 * MM}px">
		<Lockup
			{brand}
			on="brand"
			height={(brand.logos?.named ? 14 : 18) * MM}
			nameStyle="{t('h1')};color:var(--primary-foreground)"
			stacked
			maxWidth={56 * MM}
		/>
	</div>
{:else}
	<div class="relative flex h-full w-full flex-col overflow-hidden bg-background text-foreground" style:padding="{5.5 * MM}px {6 * MM}px {5 * MM}px {9 * MM}px">
		<span class="absolute inset-y-0 left-0 bg-primary" style:width="{2.5 * MM}px"></span>
		<Lockup {brand} height={6.5 * MM} nameStyle={t('h4')} maxWidth={40 * MM} />
		<p class="line-clamp-2 text-muted-foreground" style="{t('small')};margin-top:{3 * MM}px">{line}</p>
		<div class="mt-auto">
			{#if titles.length}
				<p class="text-muted-foreground" style="{t('caption')};margin-bottom:{1.2 * MM}px">{titles.join('  ·  ')}</p>
			{/if}
			{#if words.domain}<p class="text-primary" style="{t('small')};font-weight:600">{words.domain}</p>{/if}
		</div>
	</div>
{/if}
