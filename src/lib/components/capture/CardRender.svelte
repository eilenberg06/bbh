<script lang="ts">
	import type { CardValue, Entry, TextStyleValue } from '#lib/brand-json.ts';
	import { isDarkHex, onColor, styleCss, sx } from './board.ts';
	let {
		card,
		h,
		body,
		title,
		text,
		ink,
		onclick
	}: { card: Entry<CardValue>; h?: Entry<TextStyleValue>; body?: Entry<TextStyleValue>; title: string; text: string; ink: string; onclick?: () => void } = $props();
	const v = $derived(card.value);
	const fill = $derived(v.background && v.background !== 'transparent' ? v.background : v.canvas);
	const color = $derived(isDarkHex(fill) === isDarkHex(ink) ? onColor(fill) : ink);
</script>

<button
	class="hit max-h-full w-full overflow-hidden text-left"
	style={sx({
		background: v.background || 'transparent',
		border: v.borderColor ? `${v.borderWidth}px solid ${v.borderColor}` : undefined,
		borderRadius: v.radius,
		boxShadow: v.shadow || undefined,
		padding: Math.max(12, Math.min(v.padding, 18))
	})}
	{onclick}
>
	{#if h}
		<div class="clamp2" style={sx({ ...styleCss(h.value, 18), color })}>{title}</div>
	{/if}
	{#if body && text}
		<div class="clamp2 mt-1.5" style={sx({ ...styleCss(body.value, 13), color, opacity: 0.7 })}>{text}</div>
	{/if}
</button>
