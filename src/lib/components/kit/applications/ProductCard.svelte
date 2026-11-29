<script lang="ts">
	import Icon from './Icon.svelte';
	import Lockup from './Lockup.svelte';
	import { buttonRadiusAt, radiusAt, stepFor, typeAt, type Brand } from './applications.ts';

	/**
	 * What the brand offers on one card, as a pricing or product page shows it, on the quiet ground
	 * such a page has: the sign, the promise, what it means, the points it stands on with a tick
	 * each, and the one action. 720 by 900.
	 */
	let { brand }: { brand: Brand } = $props();

	const BASE = 17;
	const u = BASE / 16;
	const t = (id: string) => typeAt(brand.scale, id, BASE);
	const words = $derived(brand.words);
	const points = $derived(words.points.slice(0, 4));
</script>

<div class="flex h-full w-full items-center justify-center overflow-hidden bg-muted px-[64px] text-foreground">
	<div
		class="flex w-full flex-col border-(length:--border-width) border-border bg-card p-11 text-card-foreground shadow-lg"
		style:border-radius={radiusAt(u, 1.4)}
	>
		<div class="flex items-center justify-between gap-4">
			<Lockup {brand} height={30} nameStyle={t('h4')} maxWidth={240} />
			{#if words.tagline}
				<span
					class="inline-flex h-7 max-w-[60%] items-center truncate bg-secondary px-3 text-secondary-foreground"
					style="{t('caption')};font-weight:500"
					style:border-radius={radiusAt(u, 0.6)}>{words.tagline}</span
				>
			{/if}
		</div>
		<h2 class="mt-8" style={t(stepFor(words.headline, ['h2', 'h3'], [44]))}>{words.headline}</h2>
		{#if words.body}<p class="mt-3 line-clamp-4 text-muted-foreground" style={t('body')}>{words.body}</p>{/if}
		{#if points.length}
			<div class="my-8 h-(--border-width) bg-border"></div>
			<ul class="grid gap-5">
				{#each points as point, i (i)}
					<li class="flex gap-3.5">
						<span class="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
							<Icon name="check" size={14} />
						</span>
						<span class="min-w-0">
							{#if point.title}<span class="block" style="{t('body')};font-weight:600">{point.title}</span>{/if}
							<span class="line-clamp-2 block {point.title ? 'text-muted-foreground' : ''}" style={t(point.title ? 'small' : 'body')}>{point.text}</span>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		<span
			class="mt-9 inline-flex h-12 w-full items-center justify-center gap-2.5 bg-primary px-6 text-primary-foreground shadow-sm"
			style="{t('body')};font-weight:500"
			style:border-radius={buttonRadiusAt(u)}>{words.button}<Icon name="arrow" size={18} /></span
		>
		{#if words.domain}<p class="mt-4 text-center text-muted-foreground" style={t('caption')}>{words.domain}</p>{/if}
	</div>
</div>
