<script lang="ts">
	let { sizes, base, tall = false }: { sizes: number[]; base: number; tall?: boolean } = $props();
	const max = $derived(Math.max(...sizes));
</script>

<div>
	<div class="flex items-end gap-[3px] {tall ? 'h-24' : 'h-9'}">
		{#each sizes as s (s)}
			<span title="{s}px" class="flex-1 rounded-[2px]" style="height:{Math.max(8, (s / max) * 100)}%;background:{s === base ? 'var(--ink)' : 'var(--line-strong)'}"></span>
		{/each}
	</div>
	<div class="num mt-1 flex justify-between text-muted">
		<span>{sizes[0]}px</span>
		<span>base {base}</span>
		<span>{max}px</span>
	</div>
</div>
