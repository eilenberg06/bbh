<script lang="ts">
	import type { Look } from '#lib/theme.ts';
	import Ground from './Ground.svelte';
	import Mark from './Mark.svelte';
	import { clearSpace, wholeCanvas, type Measure } from './geometry.ts';

	/**
	 * The clear space drawn around the real logo: the drawing itself with a band of x on every side
	 * that nothing else may enter. Measured from the drawn part, not from the file's canvas.
	 */
	let { measure, look, name, ground = 'light' }: { measure: Measure | null; look: Look; name: string; ground?: 'light' | 'dark' } = $props();

	const box = $derived(measure?.box ?? wholeCanvas(1, 1));
	const space = $derived(clearSpace(box));
	// The band in units of the frame's width (`cqw`), so it is the same on all four sides.
	const pad = $derived(`${(space.x / (box.width + 2 * space.x)) * 100}cqw`);
	// Taller logos are held to a sensible height; wide ones may use the whole row.
	const outer = $derived((box.width + 2 * space.x) / (box.height + 2 * space.x));
	const labels = ['top', 'right', 'bottom', 'left'] as const;
</script>

<Ground {look} {ground} class="rounded-lg border border-border p-6 sm:p-10">
	<div class="@container w-full" style:max-width="calc(18rem * {outer})">
		<div
			class="relative rounded-sm border border-dashed border-primary bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--primary)_16%,transparent)_0_6px,transparent_6px_12px)] [print-color-adjust:exact]"
			style:padding={pad}
		>
			<div class="relative bg-background outline outline-dashed outline-primary/60">
				<Mark {measure} label="{name} logo with its clear space" class="w-full" />
			</div>
			{#each labels as side (side)}
				<span
					class={[
						'absolute flex items-center justify-center font-mono text-xs text-primary',
						side === 'top' && 'inset-x-0 top-0',
						side === 'bottom' && 'inset-x-0 bottom-0',
						side === 'left' && 'inset-y-0 left-0',
						side === 'right' && 'inset-y-0 right-0'
					]}
					style:height={side === 'top' || side === 'bottom' ? pad : undefined}
					style:width={side === 'left' || side === 'right' ? pad : undefined}
					aria-hidden="true">x</span
				>
			{/each}
		</div>
	</div>
</Ground>
