<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import type { BrandColour, Mode } from './sheet.ts';
	import Values from './Values.svelte';

	/**
	 * The brand's colours, large. Each card shows the colour in light (the big field) and in dark
	 * (the strip under it), whatever mode the page is in: the fields take their colour from the
	 * palette through an inline style, never from a class that would follow the page. The values
	 * listed are those of the mode picked above the cards, which starts as the page's mode.
	 */
	let {
		colours,
		mode,
		own = 'light'
	}: {
		colours: BrandColour[];
		mode: Mode;
		/** The brand's own mode: its colours are the large field, the other mode the strip (a dark-first brand leads with dark). */
		own?: Mode;
	} = $props();
	const other = $derived<Mode>(own === 'dark' ? 'light' : 'dark');
	const NAMES: Record<Mode, string> = { light: 'Light', dark: 'Dark' };
</script>

<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
	{#each colours as colour, index (colour.token)}
		<article class="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm">
			<CopyButton text={colour[own].hex} class="block w-full">
				{#snippet children(copied)}
					<span
						class={['flex flex-col justify-between gap-6 p-4 [print-color-adjust:exact]', index === 0 ? 'h-44' : 'h-36']}
						style:background-color={colour[own].css}
						style:color={colour.ink[own]}
					>
						<span class="flex items-start justify-between gap-2">
							<span class="heading text-xl/tight">{colour.name}</span>
							<span class="eyebrow opacity-75">{NAMES[own]}</span>
						</span>
						<span class="font-mono text-sm" aria-live="polite">{copied ? 'Copied' : colour[own].hex}</span>
					</span>
				{/snippet}
			</CopyButton>
			<CopyButton text={colour[other].hex} class="block w-full">
				{#snippet children(copied)}
					<span class="flex h-11 items-center justify-between gap-2 px-4 [print-color-adjust:exact]" style:background-color={colour[other].css} style:color={colour.ink[other]}>
						<span class="eyebrow opacity-75">{NAMES[other]}</span>
						<span class="font-mono text-xs" aria-live="polite">{copied ? 'Copied' : colour[other].hex}</span>
					</span>
				{/snippet}
			</CopyButton>
			<div class="grid flex-1 content-start gap-3 p-4">
				<div>
					<p class="flex flex-wrap items-baseline gap-x-2">
						<span class="font-mono text-xs">--{colour.token}</span>
						<span class="text-sm text-muted-foreground">{colour.family}</span>
					</p>
					<p class="mt-1 text-sm text-muted-foreground">{colour.role}</p>
					{#if colour.alsoAs.length}
						<p class="mt-1 text-xs text-muted-foreground">
							Also: {#each colour.alsoAs as token, i (token)}<span class="font-mono">{token}</span>{i < colour.alsoAs.length - 1 ? ', ' : ''}{/each}
						</p>
					{/if}
				</div>
				<div>
					<p class="eyebrow px-2 text-muted-foreground">Values in {mode}</p>
					<Values formats={colour[mode]} class="mt-1" />
				</div>
			</div>
		</article>
	{/each}
</div>
