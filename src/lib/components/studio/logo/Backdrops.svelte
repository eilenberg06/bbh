<script lang="ts">
	import Theme from '#lib/components/brand/Theme.svelte';
	import type { LogoGrounds } from '#lib/studio/logo.ts';
	import type { Look } from '#lib/theme.ts';

	/**
	 * One logo three times: on the brand's light background, on its dark background and on its
	 * brand colour, each in the look the brand has so far, whatever mode the studio is in. A drawn
	 * mark has no name in it (the drawing model draws a thing, not letters), so `name` is set beside
	 * it in the brand's heading face, as the brand page does; a logo from the material is shown alone.
	 * `sm` is a low strip for a summary. On the brand colour a mark that would vanish there is shown
	 * in one colour (`grounds`, measured on the server), as the logo pack and the kit use it.
	 */
	let {
		src,
		alt,
		look,
		name,
		size = 'lg',
		grounds = {}
	}: { src: string; alt: string; look: Look; name?: string; size?: 'lg' | 'sm'; grounds?: LogoGrounds } = $props();

	/** The one-colour version, made from the drawing by a filter: every painted pixel in the brand's ink. */
	const oneColour = $derived(grounds.onPrimary === 'one colour' ? (grounds.onPrimaryInk === 'dark' ? 'brightness-0' : 'brightness-0 invert') : '');

	/** The name's size by its longest word, so that word fits a third of the row at every width. */
	const SIZES = ['text-xl sm:text-lg lg:text-2xl', 'text-lg sm:text-base lg:text-xl', 'text-base sm:text-sm lg:text-base'];
	const longest = $derived(Math.max(0, ...(name ?? '').split(/\s+/).map((word) => word.length)));

	const GROUNDS = [
		{ key: 'light', label: 'On light', mode: 'light', class: 'bg-background text-foreground' },
		{ key: 'dark', label: 'On dark', mode: 'dark', class: 'bg-background text-foreground' },
		{ key: 'brand', label: 'On the brand colour', mode: 'light', class: 'bg-primary text-primary-foreground' }
	] as const;
</script>

<div class={['grid gap-2', size === 'lg' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-3']}>
	{#each GROUNDS as ground (ground.key)}
		<Theme {look} mode={ground.mode} class="min-w-0 rounded-lg">
			<figure
				class={[
					'grid min-w-0 place-items-center gap-2 rounded-lg border-(length:--border-width) border-border',
					ground.class,
					size === 'lg' ? 'aspect-[4/3] p-5' : 'h-24 p-3'
				]}
				data-ground={ground.key}
			>
				<div class={['flex w-full min-w-0 items-center justify-center', size === 'lg' ? 'h-28 gap-3' : 'h-12 gap-2']}>
					<img
						{src}
						alt={ground.key === 'light' ? alt : ''}
						class={['h-full w-auto min-w-0 shrink object-contain', ground.key === 'brand' && oneColour]}
						loading="lazy"
					/>
					{#if name}
						<!-- Breaks only between words, never inside one ("Liftl/og"): a longer name is set smaller instead. -->
						<span
							class={[
								'heading max-w-3/5 shrink-0 leading-tight break-normal hyphens-none',
								size === 'sm' ? 'text-sm max-sm:hidden' : SIZES[longest > 12 ? 2 : longest > 8 ? 1 : 0]
							]}>{name}</span
						>
					{/if}
				</div>
				{#if size === 'lg'}
					<figcaption class="text-xs">{ground.key === 'brand' && oneColour ? `${ground.label}, in one colour` : ground.label}</figcaption>
				{:else}
					<figcaption class="sr-only">{ground.label}</figcaption>
				{/if}
			</figure>
		</Theme>
	{/each}
</div>
