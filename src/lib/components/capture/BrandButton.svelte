<script lang="ts">
	import type { ButtonValue, Entry } from '#lib/brand-json.ts';
	import { fam, sx } from './board.ts';
	let { b, onclick }: { b: Entry<ButtonValue>; onclick?: () => void } = $props();
	const v = $derived(b.value);
</script>

<button
	{onclick}
	class="hit inline-flex items-center justify-center whitespace-nowrap"
	style={sx({
		background: v.background || 'transparent',
		color: v.color,
		border: v.borderColor ? `${v.borderWidth}px solid ${v.borderColor}` : 'none',
		borderRadius: v.radius >= 9999 ? 999 : v.radius,
		padding: `${v.paddingY}px ${Math.max(v.paddingX, 12)}px`,
		height: v.height,
		fontFamily: fam(v.cssFamily, v.family),
		fontSize: v.size,
		fontWeight: v.weight,
		letterSpacing: `${v.letterSpacing}em`,
		textTransform: v.transform,
		boxShadow: v.shadow || undefined
	})}
>
	{v.text}
</button>
