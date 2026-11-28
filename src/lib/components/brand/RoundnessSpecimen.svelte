<script lang="ts">
	import type { Roundness } from '#lib/brand.ts';
	import type { Copy } from './kit.ts';
	import MiniUI from './MiniUI.svelte';

	/** A radius: the corner itself, the four sizes shadcn/ui derives from it, and an interface. */
	let { roundness, name, copy }: { roundness: Roundness; name: string; copy: Copy } = $props();

	// The factors are the ones `src/app.css` derives the steps with.
	const STEPS = [
		{ name: 'sm', set: 'rounded-sm', factor: 0.6 },
		{ name: 'md', set: 'rounded-md', factor: 0.8 },
		{ name: 'lg', set: 'rounded-lg', factor: 1 },
		{ name: 'xl', set: 'rounded-xl', factor: 1.4 }
	];

	// Each step in px, so a measured radius can be checked against what was seen ("cards 20 px").
	const base = $derived(parseFloat(roundness.radius) * (roundness.radius.trim().endsWith('px') ? 1 : 16) || 0);
	const px = (factor: number) => `${Math.round(base * factor)} px`;
</script>

<div class="grid gap-5">
	<div class="flex items-end gap-4">
		<!-- One corner, enlarged four times, so even a slight radius can be seen. -->
		<div
			class="size-20 shrink-0 border-s-2 border-t-2 border-foreground"
			style:border-top-left-radius="calc(var(--radius) * 4)"
			aria-hidden="true"
		></div>
		<div class="min-w-0">
			<p class="font-mono text-2xl leading-none">{roundness.radius}</p>
			<p class="mt-1.5 text-sm text-muted-foreground">{roundness.note}</p>
		</div>
	</div>

	<div class="grid grid-cols-4 gap-2">
		{#each STEPS as step (step.name)}
			<div>
				<div class="{step.set} aspect-square border-(length:--border-width) border-border bg-muted"></div>
				<p class="mt-1 text-center font-mono text-[10px] text-muted-foreground">{step.name} · {px(step.factor)}</p>
			</div>
		{/each}
	</div>

	<MiniUI {name} {copy} />
</div>
