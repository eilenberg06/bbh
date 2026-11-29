<script lang="ts">
	import type { Source } from '#lib/brand-json.ts';
	let { s, dark = false }: { s: Source; dark?: boolean } = $props();
	const col = $derived(dark ? 'rgba(255,255,255,.75)' : 'var(--ink)');
	const soft = $derived(dark ? 'rgba(255,255,255,.45)' : 'var(--faint)');
	const title = $derived(
		s === 'both' ? 'In the guidelines and on the live site' : s === 'declared' ? 'In the guidelines only' : s === 'generated' ? 'Generated' : 'Seen on the live site'
	);
</script>

<span
	{title}
	aria-label={title}
	class="inline-block h-[7px] w-[7px] shrink-0 rounded-full"
	style={s === 'both' ? `background:${col}` : s === 'declared' ? `box-shadow:inset 0 0 0 1.25px ${soft}` : `background:${soft}`}
></span>
