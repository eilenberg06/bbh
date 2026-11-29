<script lang="ts">
	import Download from '@lucide/svelte/icons/download';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { at } from '#lib/at.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import type { ExportEntry } from '#lib/exports.ts';
	import { Button } from '#lib/components/ui/button/index.ts';

	/**
	 * The logo in motion, when an animation is approved: it plays inside an `<img>` (the animation
	 * is CSS inside the SVG, so nothing in it runs), and "Replay" loads it again to start it over.
	 * Without one, the still logo and what to do; without a logo, only what to do.
	 */
	let { name, logo, animated }: { name: string; logo: string | null; animated?: ExportEntry } = $props();

	const ready = $derived(animated && !animated.unavailable ? animated : undefined);
	let play = $state(0);
	const src = $derived(ready ? `${at(ready.href)}${play ? `?play=${play}` : ''}` : undefined);
	const team = useTeam();
</script>

{#if ready && src}
	<div class="grid gap-4 md:grid-cols-[2fr_1fr]">
		<div class="grid min-h-64 place-items-center rounded-xl border-(length:--border-width) border-border bg-card p-8 shadow-sm">
			{#key src}
				<img {src} alt={`${name} logo, animated`} class="max-h-56 w-auto max-w-full" />
			{/key}
		</div>
		<div class="grid content-start gap-3">
			<p class="text-sm/6 text-muted-foreground">
				The approved animation, as one SVG file. It plays wherever an SVG may animate (a web page, an email that shows images, a
				presentation tool that keeps SVG). Where a reader asks for less motion, show the still logo instead.
			</p>
			<div class="no-print flex flex-wrap gap-2">
				<Button variant="outline" size="sm" onclick={() => (play += 1)}><RotateCcw /> Replay</Button>
				<Button variant="outline" size="sm" href={at(ready.href)} download="logo-animated.svg"><Download /> logo-animated.svg</Button>
			</div>
		</div>
	</div>
{:else}
	<div class="flex flex-wrap items-center gap-5 rounded-xl bg-muted/60 p-5 sm:p-6">
		{#if logo}
			<span class="grid size-20 shrink-0 place-items-center rounded-lg bg-card p-3 shadow-sm">
				<img src={logo} alt={`${name} logo`} class="max-h-full max-w-full" />
			</span>
		{/if}
		<div class="grid min-w-0 flex-1 basis-64 gap-1">
			<p class="font-medium">{logo ? 'The logo does not move yet.' : 'There is no logo yet.'}</p>
			<p class="text-sm/6 text-muted-foreground">
				{logo
					? 'Animation ideas for it can be built and compared in the studio; the one that is approved plays here and downloads as one file.'
					: 'Once the logo is chosen in the studio, its animation is built there too and plays here.'}
			</p>
		</div>
		{#if team()}<Button href={at('/studio?view=logo')} variant="outline" class="no-print">Open the studio</Button>{/if}
	</div>
{/if}
