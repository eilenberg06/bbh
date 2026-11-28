<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * A typeface seen in a source, set in itself when the source carried the file. The file is
	 * registered with the `FontFace` API under a name of our own, never as CSS text built from what
	 * was captured; without a file, or if it does not load, the name is set in the page's face.
	 */
	let { family, url, detail }: { family: string; url?: string; detail?: string } = $props();

	let loaded = $state<string | undefined>();

	onMount(() => {
		if (!url || typeof FontFace === 'undefined') return;
		const alias = `source-face-${Math.random().toString(36).slice(2, 10)}`;
		const face = new FontFace(alias, `url(${JSON.stringify(url)})`);
		let gone = false;
		face
			.load()
			.then(() => {
				if (gone) return;
				document.fonts.add(face);
				loaded = alias;
			})
			.catch(() => {});
		return () => {
			gone = true;
			document.fonts.delete(face);
		};
	});
</script>

<span class="inline-flex min-w-0 items-center gap-2 rounded-md border-(length:--border-width) border-border bg-background px-2 py-1">
	<span class="text-lg leading-none" style={loaded ? `font-family: "${loaded}"` : undefined} aria-hidden="true">Aa</span>
	<span class="min-w-0">
		<span class="block truncate text-xs font-medium">{family}</span>
		{#if detail}<span class="block truncate text-[11px] text-muted-foreground">{detail}</span>{/if}
	</span>
</span>
