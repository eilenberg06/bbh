<script lang="ts">
	let { rows }: { rows: [string, string][] } = $props();
</script>

<dl class="grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5 text-[12px]">
	{#each rows as [k, v] (k)}
		<div class="contents">
			<dt class="text-muted">{k}</dt>
			<dd class="num break-words text-[11.5px] text-ink-2">{v}</dd>
		</div>
	{/each}
</dl>
