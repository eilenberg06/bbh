<script lang="ts">
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { isWordmark } from '#lib/components/kit/shell/wordmark.ts';
	import { cn } from '#lib/utils.ts';
	import { inkOf, inkReads, logoFor, monogram, type Ink } from './frame.ts';

	/**
	 * The brand's mark in the frame: the chosen logo (through `<img>`, it is a drawing from outside),
	 * else the first letter of the name on the brand colour, else, before anything is started, a
	 * quiet sign that something is about to be made. A logo that is a wordmark (`wordmark.ts`) is
	 * shown at its own width, without the square, and `wordmark` tells the frame to leave the name
	 * beside it out, since the logo already says it.
	 *
	 * The logo must be seen on the bar in either mode. Once it has loaded, how light its ink is is
	 * measured (`inkOf`), and the version of the logo pack that reads on the ground is shown where
	 * the logo itself would not: the one made for dark grounds on a dark bar, the black one-colour
	 * version for a white logo on a light bar (a dark-first brand such as Linear in light mode).
	 *
	 * Before a logo is chosen the frame shows the one read from the brand's material (`alone`): there
	 * is no pack of versions for it yet, so where it would not read on the ground it is set on a small
	 * tile in the page colour of the look's other mode (`grounds`: dark ink on the light page colour in
	 * dark mode), which is the ground it was made for. Where it does not load, the letter stands in.
	 */
	let {
		logo,
		name,
		onDark,
		onLight,
		dark: ground = false,
		alone = false,
		grounds,
		wordmark = $bindable(false),
		class: className
	}: {
		logo: string | null;
		name: string | undefined;
		/** The address of the logo for dark grounds (an export that may not exist). */
		onDark?: string;
		/** The address of a version that reads on a light ground (the black one-colour logo). */
		onLight?: string;
		/** The ground it sits on is dark: dark mode, or a brand that is light on dark by nature. */
		dark?: boolean;
		/** The logo has no other versions (one read from the material): when it does not read, it gets a tile. */
		alone?: boolean;
		/** The look's page colour in each mode, for the tile under a lone logo that does not read on the bar. */
		grounds?: { light: string; dark: string };
		wordmark?: boolean;
		class?: string;
	} = $props();

	const letter = $derived(monogram(name));
	// What was measured of which logo; a new logo is judged once it has loaded.
	let measured = $state<{ logo: string; wide: boolean; ink: Ink } | null>(null);
	let failed = $state<string | null>(null);
	/** The logo itself did not load. */
	let broken = $state<string | null>(null);
	const known = $derived(measured && measured.logo === logo ? measured : null);
	/** A lone logo whose ink is lost on the bar: the colour of the tile it is set on, or `null` when it reads as it is. */
	const tile = $derived(alone && known && !inkReads(known.ink, ground) ? (grounds?.[ground ? 'light' : 'dark'] ?? null) : null);
	const shown = $derived.by(() => {
		if (!logo || broken === logo) return null;
		if (alone && known && !inkReads(known.ink, ground)) return tile ? logo : null;
		const pick = logoFor(known?.ink ?? null, ground, { logo, onDark, onLight });
		return pick === failed ? logo : pick;
	});
	$effect(() => {
		wordmark = Boolean(shown) && known?.wide === true;
	});

	function loaded(event: Event) {
		const img = event.currentTarget as HTMLImageElement;
		// Only the logo itself is measured; a version swapped in keeps what was learnt from it.
		if (!logo || img.getAttribute('src') !== logo) return;
		measured = { logo, wide: isWordmark(img.naturalWidth, img.naturalHeight), ink: inkOf(img) };
	}
</script>

{#if logo && shown}
	<span
		class={cn(
			'inline-flex h-8 shrink-0 items-center',
			wordmark ? 'w-auto max-w-[9rem]' : 'w-8 justify-center',
			tile && 'rounded-md transition-colors',
			tile && (wordmark ? 'px-2 py-1.5' : 'p-1'),
			className
		)}
		style:background-color={tile}
	>
		<img
			src={shown}
			alt={wordmark ? (name ?? '') : ''}
			class={cn('object-contain', wordmark ? 'h-full w-auto max-w-full object-left' : 'size-full')}
			onload={loaded}
			onerror={() => {
				if (shown !== logo) failed = shown;
				else broken = logo;
			}}
		/>
	</span>
{:else if letter}
	<span
		class={cn(
			'heading inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground shadow-sm transition-colors',
			className
		)}
		aria-hidden="true">{letter}</span
	>
{:else}
	<span
		class={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground', className)}
		aria-hidden="true"
	>
		<Sparkles class="size-4" />
	</span>
{/if}
