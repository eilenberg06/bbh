<script lang="ts">
	import { at } from '#lib/at.ts';
</script>

<a href={at('/capture')} class="flex items-center gap-2 text-[13px] font-medium text-ink" aria-label="Brand capture home">
	<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
		<rect x="1" y="1" width="6" height="6" rx="1.5" style="fill:var(--ink)" />
		<rect x="9" y="1" width="6" height="6" rx="3" style="fill:var(--faint)" />
		<rect x="1" y="9" width="14" height="6" rx="1.5" style="fill:var(--line-strong)" />
	</svg>
</a>
