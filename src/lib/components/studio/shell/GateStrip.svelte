<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { entryView, gateOfView, type GateEntry } from './frame.ts';

	/**
	 * On phones and tablets: every gate as a chip in a strip that scrolls sideways, the open one in
	 * view. With one gate per decision the gates are the places to move between, so the strip
	 * carries all of them; the full stepper with what each still needs opens from the bar.
	 */
	let { studio, entries }: { studio: Studio; entries: GateEntry[] } = $props();

	const active = $derived(gateOfView(entries, studio.view));
	const started = $derived(studio.state.draft !== null);

	let strip = $state<HTMLElement>();
	$effect(() => {
		// Again whenever another gate opens.
		void active?.gate.id;
		const chip = strip?.querySelector<HTMLElement>('[aria-current="step"]');
		if (!strip || !chip || strip.scrollWidth <= strip.clientWidth) return;
		const left = chip.offsetLeft - strip.offsetLeft;
		if (left < strip.scrollLeft || left + chip.offsetWidth > strip.scrollLeft + strip.clientWidth)
			strip.scrollTo({ left: left - 16, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
	});
</script>

<div bind:this={strip} class="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
	{#each entries as entry (entry.gate.id)}
		{@const isActive = active?.gate.id === entry.gate.id}
		<button
			type="button"
			class={[
				'inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors',
				isActive
					? 'bg-primary text-primary-foreground'
					: entry.current && started
						? 'text-foreground hover:bg-accent'
						: 'text-muted-foreground hover:bg-accent hover:text-foreground'
			]}
			aria-current={isActive ? 'step' : undefined}
			onclick={() => studio.go(entryView(studio.state, entry))}
		>
			{#if entry.passed}<Check class="size-3" aria-label="Passed:" />{/if}
			{entry.gate.title}
		</button>
	{/each}
</div>
