<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Application } from './applications.ts';

	/**
	 * A piece at its real size, scaled to fit the width there is (never wider than `app.shown`), so
	 * what the page shows is exactly what the PNG holds. Until the page has measured the room, the
	 * piece keeps its place and stays hidden rather than showing at the wrong size.
	 */
	let { app, label, children }: { app: Application; label: string; children: Snippet } = $props();

	let width = $state(0);
	const scale = $derived(width ? width / app.width : 0);
</script>

<div
	class="relative w-full overflow-hidden border-(length:--border-width) border-border shadow-md"
	style:aspect-ratio="{app.width} / {app.height}"
	style:max-width="{app.shown}px"
	role="img"
	aria-label={label}
	bind:clientWidth={width}
>
	<div
		class="absolute top-0 left-0 origin-top-left"
		style:width="{app.width}px"
		style:height="{app.height}px"
		style:transform="scale({scale})"
		style:visibility={scale ? 'visible' : 'hidden'}
		aria-hidden="true"
		inert
	>
		{@render children()}
	</div>
</div>
