<script lang="ts">
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { isWordmark } from '#lib/components/kit/shell/wordmark.ts';
	import { cn } from '#lib/utils.ts';
	import { inkOf, logoFor, monogram, type Ink } from './frame.ts';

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
	 */
	let {
		logo,
		name,
		onDark,
		onLight,
		dark: ground = false,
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
		wordmark?: boolean;
		class?: string;
	} = $props();

	const letter = $derived(monogram(name));
	// What was measured of which logo; a new logo is judged once it has loaded.
	let measured = $state<{ logo: string; wide: boolean; ink: Ink } | null>(null);
	let failed = $state<string | null>(null);
	const known = $derived(measured && measured.logo === logo ? measured : null);
	$effect(() => {
		wordmark = Boolean(logo) && known?.wide === true;
	});
	const shown = $derived.by(() => {
		if (!logo) return null;
		const pick = logoFor(known?.ink ?? null, ground, { logo, onDark, onLight });
		return pick === failed ? logo : pick;
	});

	function loaded(event: Event) {
		const img = event.currentTarget as HTMLImageElement;
		// Only the logo itself is measured; a version swapped in keeps what was learnt from it.
		if (!logo || img.getAttribute('src') !== logo) return;
		measured = { logo, wide: isWordmark(img.naturalWidth, img.naturalHeight), ink: inkOf(img) };
	}
</script>

{#if logo && shown}
	<span class={cn('inline-flex h-8 shrink-0 items-center', wordmark ? 'w-auto max-w-[9rem]' : 'w-8 justify-center', className)}>
		<img
			src={shown}
			alt={wordmark ? (name ?? '') : ''}
			class={cn('object-contain', wordmark ? 'h-full w-auto max-w-full object-left' : 'size-full')}
			onload={loaded}
			onerror={() => {
				if (shown !== logo) failed = shown;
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
