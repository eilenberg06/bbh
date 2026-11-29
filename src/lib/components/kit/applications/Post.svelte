<script lang="ts">
	import Icon from './Icon.svelte';
	import Lockup from './Lockup.svelte';
	import { buttonRadiusAt, radiusAt, stepFor, typeAt, type Brand } from './applications.ts';

	/**
	 * A square post, 1080 by 1080. With a picture of the brand's own: the picture, and below it the
	 * promise and the sign on the page's ground. Without one: the promise large on the brand colour,
	 * the mark cropped large behind it, the sign at the top and the one action at the foot.
	 */
	let { brand }: { brand: Brand } = $props();

	const BASE = 40;
	const u = BASE / 16;
	const t = (id: string) => typeAt(brand.scale, id, BASE);
	const words = $derived(brand.words);
	const picture = $derived(brand.pictures[0]);
	const mark = $derived(brand.logos && !brand.logos.named ? brand.logos.brand : undefined);
</script>

{#if picture}
	<div class="flex h-full w-full flex-col overflow-hidden bg-background text-foreground">
		<img src={picture.src} alt={picture.alt} class="h-[600px] w-full shrink-0 object-cover" />
		<div class="flex min-h-0 flex-1 flex-col justify-between p-[80px] pt-[64px]">
			<p class="line-clamp-3" style={t(stepFor(words.headline, ['h2', 'h3'], [34]))}>{words.headline}</p>
			<div class="flex items-center justify-between gap-8">
				<Lockup {brand} height={56} nameStyle={t('h4')} maxWidth={420} />
				{#if words.domain}<span class="text-muted-foreground" style={t('small')}>{words.domain}</span>{/if}
			</div>
		</div>
	</div>
{:else}
	<div class="relative h-full w-full overflow-hidden bg-primary text-primary-foreground">
		{#if mark && !mark.tile}
			<!-- The mark, cropped and faint: the brand colour carries it without a second colour. -->
			<img src={mark.src} alt="" class="absolute right-[-180px] bottom-[-120px] h-[720px] w-auto max-w-none opacity-[0.12]" />
		{/if}
		<div class="relative flex h-full flex-col justify-between p-[88px]">
			<div class="flex items-center justify-between gap-8">
				<Lockup {brand} on="brand" height={60} nameStyle="{t('h4')};color:var(--primary-foreground)" maxWidth={460} />
				{#if words.domain}<span class="opacity-80" style={t('small')}>{words.domain}</span>{/if}
			</div>
			<div>
				<p class="line-clamp-4 max-w-[880px]" style={t(stepFor(words.headline, ['display', 'h1', 'h2', 'h3'], [28, 40, 60]))}>{words.headline}</p>
				<span
					class="mt-14 inline-flex h-[104px] items-center gap-5 bg-background px-12 text-foreground"
					style="{t('small')};font-weight:500"
					style:border-radius={buttonRadiusAt(u)}>{words.button}<Icon name="arrow" size={40} /></span
				>
			</div>
		</div>
	</div>
{/if}
