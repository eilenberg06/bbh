<script lang="ts">
	import type { Snippet } from 'svelte';
	import { isDarkHex } from './board.ts';

	let {
		area,
		label,
		meta,
		canvas,
		class: className = '',
		pad = true,
		children
	}: { area: string; label: string; meta?: Snippet | string; canvas?: string; class?: string; pad?: boolean; children: Snippet } = $props();
	const dark = $derived(canvas ? isDarkHex(canvas) : false);
</script>

<section
	style="grid-area:{area};background:{canvas || 'var(--tile)'}"
	class="hairline relative flex min-h-0 flex-col overflow-hidden rounded-[10px] {className}"
>
	<div class="flex shrink-0 items-center justify-between gap-2 {pad ? 'px-3.5 pt-3' : 'absolute inset-x-0 top-0 z-10 px-3.5 pt-3'}">
		<span class="label" style={dark ? 'color:rgba(255,255,255,.6)' : undefined}>{label}</span>
		{#if meta}
			<span class="label" style={dark ? 'color:rgba(255,255,255,.5)' : undefined}>
				{#if typeof meta === 'string'}{meta}{:else}{@render meta()}{/if}
			</span>
		{/if}
	</div>
	<div class="min-h-0 flex-1 {pad ? 'px-3.5 pt-2 pb-3' : ''}">{@render children()}</div>
</section>
