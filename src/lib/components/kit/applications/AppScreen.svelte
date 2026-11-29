<script lang="ts">
	import Icon from './Icon.svelte';
	import Lockup from './Lockup.svelte';
	import { buttonRadiusAt, radiusAt, stepFor, typeAt, type Brand } from './applications.ts';

	/**
	 * The home screen of the brand's app on a phone, 390 by 844 points: the phone's status bar, the
	 * sign, the promise, a card in the brand colour with the one action (above it a picture of the
	 * brand's own, if it has one), the points it stands on as a list, and the tab bar.
	 */
	let { brand }: { brand: Brand } = $props();

	const t = (id: string) => typeAt(brand.scale, id, 16);
	const words = $derived(brand.words);
	const picture = $derived(brand.pictures[1] ?? brand.pictures[0]);
	const points = $derived(words.points.slice(0, picture ? 2 : 3));
	const initial = $derived(brand.name.trim().charAt(0).toUpperCase());
</script>

<div class="relative flex h-full w-full flex-col overflow-hidden bg-background text-foreground">
	<!-- The phone's own bar: the time and the signal, in the system's face, as every app has it. -->
	<div class="flex h-[47px] shrink-0 items-end justify-between px-8 pb-2 font-sans text-[15px] font-semibold">
		<span style="font-family:ui-sans-serif, system-ui, sans-serif">9:41</span>
		<span class="flex items-center gap-1.5">
			<svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor" aria-hidden="true"
				><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="4.5" y="5" width="3" height="6" rx="1" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" /><rect
					x="13.5"
					y="0"
					width="3"
					height="11"
					rx="1"
				/></svg
			>
			<svg width="25" height="12" viewBox="0 0 25 12" fill="none" aria-hidden="true"
				><rect x="0.5" y="0.5" width="21" height="11" rx="3.5" stroke="currentColor" opacity="0.4" /><rect x="2" y="2" width="18" height="8" rx="2" fill="currentColor" /><path
					d="M23 4v4c.8-.3 1.3-1.1 1.3-2S23.8 4.3 23 4z"
					fill="currentColor"
					opacity="0.4"
				/></svg
			>
		</span>
	</div>

	<div class="flex shrink-0 items-center justify-between px-5 pt-3">
		<Lockup {brand} height={28} nameStyle={t('h4')} maxWidth={200} />
		<span class="inline-flex size-9 items-center justify-center rounded-full bg-secondary text-secondary-foreground" style="{t('small')};font-weight:600">{initial}</span>
	</div>

	<div class="min-h-0 flex-1 overflow-hidden px-5 pt-6">
		<h1 style={t(stepFor(words.headline, ['h2', 'h3'], [34]))}>{words.headline}</h1>

		{#if picture}
			<img src={picture.src} alt={picture.alt} class="mt-5 h-40 w-full object-cover" style:border-radius={radiusAt(1, 1.4)} />
		{/if}

		<div class="mt-5 bg-primary p-5 text-primary-foreground shadow-md" style:border-radius={radiusAt(1, 1.4)}>
			{#if words.body}<p class="line-clamp-3 opacity-90" style={t('small')}>{words.body}</p>{/if}
			<span
				class="mt-4 inline-flex h-10 items-center gap-2 bg-background px-4 text-foreground"
				style="{t('small')};font-weight:500"
				style:border-radius={buttonRadiusAt(1)}>{words.button}<Icon name="arrow" size={16} /></span
			>
		</div>

		{#if points.length}
			<ul class="mt-6 divide-y divide-border overflow-hidden border-(length:--border-width) border-border bg-card text-card-foreground shadow-sm" style:border-radius={radiusAt(1, 1)}>
				{#each points as point, i (i)}
					<li class="flex items-center gap-3 px-4 py-3.5">
						<span class="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground" style="{t('small')};font-weight:600"
							>{i + 1}</span
						>
						<span class="min-w-0 flex-1">
							{#if point.title}<span class="block truncate" style="{t('small')};font-weight:600">{point.title}</span>{/if}
							<span class="line-clamp-1 block text-muted-foreground" style={t('caption')}>{point.text}</span>
						</span>
						<Icon name="chevron" size={16} class="text-muted-foreground" />
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<nav class="shrink-0 border-t-(length:--border-width) border-border bg-background" aria-hidden="true">
		<div class="flex items-center justify-around px-6 pt-2.5">
			<span class="inline-flex flex-col items-center text-primary"><Icon name="home" size={24} /></span>
			<span class="inline-flex flex-col items-center text-muted-foreground"><Icon name="search" size={24} /></span>
			<span class="inline-flex flex-col items-center text-muted-foreground"><Icon name="grid" size={24} /></span>
			<span class="inline-flex flex-col items-center text-muted-foreground"><Icon name="user" size={24} /></span>
		</div>
		<div class="flex justify-center pt-5 pb-2"><span class="h-[5px] w-[134px] rounded-full bg-foreground"></span></div>
	</nav>
</div>
