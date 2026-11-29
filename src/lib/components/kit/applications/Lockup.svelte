<script lang="ts">
	import type { Brand } from './applications.ts';

	/**
	 * The brand's sign at a given height: its logo (only ever as an `<img>`), with the name set
	 * beside it in the heading face when the logo does not carry the name itself. Without a logo,
	 * the name alone. A logo with no version for the ground it is on sits on a small tile of the
	 * background it is drawn for (the light one, unless it only reads on dark), so it never disappears.
	 */
	let {
		brand,
		on = 'ground',
		height,
		/** Inline style of the name: a step of the type scale (`typeAt`). */
		nameStyle,
		/** Widest the logo may be, in px. */
		maxWidth,
		/** False to leave the name out even beside a mark (where the name is set elsewhere). */
		withName = true,
		/** The name under the mark instead of beside it. */
		stacked = false,
		class: className = ''
	}: {
		brand: Brand;
		on?: 'ground' | 'brand';
		height: number;
		nameStyle: string;
		maxWidth?: number;
		withName?: boolean;
		stacked?: boolean;
		class?: string;
	} = $props();

	const placed = $derived(brand.logos ? brand.logos[on] : null);
	// A wide logo that carries the name is set a little taller, since its lettering is only part of its height.
	const logoHeight = $derived(brand.logos?.named ? height * 1.15 : height);
	const width = $derived(brand.logos ? Math.min(logoHeight * brand.logos.ratio, maxWidth ?? Infinity) : 0);
</script>

<span class="inline-flex min-w-0 items-center {stacked ? 'flex-col text-center' : ''} {className}" style:gap="{height * (stacked ? 0.2 : 0.32)}px">
	{#if placed}
		<span
			class="inline-flex shrink-0"
			style:background={placed.tile ? brand.look.colors[placed.tileOn ?? 'light'].background : undefined}
			style:padding={placed.tile ? `${height * 0.16}px ${height * 0.24}px` : undefined}
			style:border-radius={placed.tile ? 'calc(var(--radius) * 0.6)' : undefined}
		>
			<img src={placed.src} alt={brand.name} class="block object-contain" style:height="{width / brand.logos!.ratio}px" style:width="{width}px" />
		</span>
	{/if}
	{#if withName && (!placed || !brand.logos?.named)}
		<span class="truncate" style={nameStyle}>{brand.name}</span>
	{/if}
</span>
