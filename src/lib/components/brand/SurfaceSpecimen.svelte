<script lang="ts">
	import type { Surface } from '#lib/brand.ts';
	import type { Copy } from './kit.ts';
	import MiniUI from './MiniUI.svelte';

	/** A surface style: its line weight, its three depths, and an interface drawn with them. */
	let { surface, name, copy }: { surface: Surface; name: string; copy: Copy } = $props();

	// A shadow of no size (`0 0 #0000`, see `presets.ts`) is no shadow, the same as `none`.
	const flat = $derived(Object.values(surface.shadow).every((shadow) => shadow === 'none' || /^0 0 #0000$/.test(shadow.trim())));
	const DEPTHS = [
		{ name: 'sm', set: 'shadow-sm' },
		{ name: 'md', set: 'shadow-md' },
		{ name: 'lg', set: 'shadow-lg' }
	];
</script>

<div class="grid gap-5">
	<div>
		<p class="font-mono text-2xl leading-none">{surface.borderWidth} <span class="text-sm text-muted-foreground">lines, {flat ? 'no shadows' : 'shadows'}</span></p>
		<p class="mt-1.5 text-sm text-muted-foreground">{surface.note}</p>
	</div>

	<div class="grid grid-cols-3 gap-4 rounded-lg bg-muted/60 p-4 pb-5">
		{#each DEPTHS as depth (depth.name)}
			<div class="{depth.set} flex aspect-[4/3] items-end rounded-lg border-(length:--border-width) border-border bg-card p-2">
				<span class="font-mono text-[10px] text-muted-foreground">{depth.name}</span>
			</div>
		{/each}
	</div>

	<MiniUI {name} {copy} class="shadow-md" />
</div>
