<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Renders text at the largest size (<= max) that fits its parent box. */
	let { max, min = 18, style, onclick, children }: { max: number; min?: number; style: string; onclick?: () => void; children: Snippet } = $props();
	let el: HTMLButtonElement | undefined = $state();
	let size = $state(0);

	$effect(() => {
		const node = el;
		const parent = node?.parentElement;
		void max;
		void min;
		if (!node || !parent) return;
		const fit = () => {
			let lo = min,
				hi = Math.round(max),
				best = min;
			while (lo <= hi) {
				const mid = (lo + hi) >> 1;
				node.style.fontSize = `${mid}px`;
				if (node.scrollHeight <= parent.clientHeight + 1 && node.scrollWidth <= parent.clientWidth + 1) {
					best = mid;
					lo = mid + 1;
				} else hi = mid - 1;
			}
			node.style.fontSize = `${best}px`;
			size = best;
		};
		fit();
		const ro = new ResizeObserver(fit);
		ro.observe(parent);
		document.fonts?.ready.then(fit);
		// Captured fonts are added after mount; refit when each finishes loading.
		document.fonts?.addEventListener('loadingdone', fit);
		return () => {
			ro.disconnect();
			document.fonts?.removeEventListener('loadingdone', fit);
		};
	});
</script>

<button bind:this={el} {onclick} class="hit block w-full rounded-[6px] text-left" style="{style};font-size:{size || max}px">
	{@render children()}
</button>
