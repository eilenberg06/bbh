<script lang="ts">
	import type { Motion } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { bezier, type Copy } from './kit.ts';

	/**
	 * A motion preset: its curve drawn out, three things that keep moving on a fixed beat so the
	 * presets can be compared side by side, and two things to try with the pointer. A brand whose
	 * own site was seen bringing things in at another speed says so in a quiet second row.
	 */
	let { motion, copy }: { motion: Motion; copy: Copy } = $props();

	const [x1, y1, x2, y2] = $derived(bezier(motion));
	// Time runs left to right, progress bottom to top; the box leaves room for an overshoot.
	const curve = $derived(`M0,100 C${x1 * 100},${100 - y1 * 100} ${x2 * 100},${100 - y2 * 100} 100,0`);
</script>

<div class="grid gap-5">
	<div class="flex items-center gap-4">
		<svg viewBox="-4 -34 108 140" class="h-24 w-[4.6rem] shrink-0 overflow-visible" aria-hidden="true">
			<path d="M0,100 H100 M0,0 H100" fill="none" stroke="var(--border)" stroke-width="1.5" />
			<path d={curve} fill="none" stroke="var(--primary)" stroke-width="4" stroke-linecap="round" />
			<circle cx="0" cy="100" r="5" fill="var(--foreground)" />
			<circle cx="100" cy="0" r="5" fill="var(--foreground)" />
		</svg>
		<div class="min-w-0">
			<p class="font-mono text-2xl leading-none">{motion.duration}</p>
			<p class="mt-1.5 font-mono text-[11px] break-words text-muted-foreground">{motion.easing}</p>
			<p class="mt-1.5 text-sm text-muted-foreground">{motion.note}</p>
		</div>
	</div>

	{#if motion.entrance}
		<dl class="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border pt-3">
			<dt class="eyebrow text-muted-foreground">Entrances</dt>
			<dd class="font-mono text-sm">{motion.entrance.duration}</dd>
			<dd class="min-w-0 font-mono text-[11px] break-words text-muted-foreground">{motion.entrance.easing}</dd>
		</dl>
	{/if}

	<div class="motion-beat grid gap-4 rounded-lg bg-muted/60 p-4">
		<div class="relative h-5">
			<div class="absolute inset-x-0 top-1/2 h-px bg-border"></div>
			<div class="motion-dot absolute top-0 size-5 rounded-full bg-primary"></div>
		</div>
		<div class="flex items-center gap-3">
			<span class="motion-track flex h-5 w-9 shrink-0 items-center rounded-full p-0.5">
				<span class="motion-thumb block size-4 rounded-full bg-background shadow-sm"></span>
			</span>
			<span class="motion-rise min-w-0 flex-1 truncate rounded-md border-(length:--border-width) border-border bg-card px-3 py-2 text-sm shadow-md">
				{copy.headline}
			</span>
		</div>
	</div>

	<div class="flex flex-wrap items-center gap-3">
		<Button class="hover:-translate-y-1 hover:shadow-lg">{copy.button}</Button>
		<Button variant="outline" class="hover:scale-105">Hover or focus me</Button>
	</div>
</div>
