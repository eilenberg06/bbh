<script lang="ts" module>
	/**
	 * Each font address is registered once per page, whatever number of cards show it: the alias it
	 * goes by, once it has loaded. Thirty sources used to fetch the same file ten times over.
	 */
	const faces = new Map<string, Promise<string | undefined>>();

	function register(url: string): Promise<string | undefined> {
		let face = faces.get(url);
		if (!face) {
			const alias = `source-face-${faces.size + 1}`;
			const font = new FontFace(alias, `url(${JSON.stringify(url)})`);
			face = font.load().then(
				() => {
					document.fonts.add(font);
					return alias;
				},
				() => undefined
			);
			faces.set(url, face);
		}
		return face;
	}
</script>

<script lang="ts">
	/**
	 * A typeface seen in a source, set in itself when the source carried the file. The file is
	 * registered with the `FontFace` API under a name of our own, never as CSS text built from what
	 * was captured, and only once the sample scrolls into view; without a file, or if it does not
	 * load, the name is set in the page's face.
	 */
	let { family, url, detail }: { family: string; url?: string; detail?: string } = $props();

	let loaded = $state<string | undefined>();
	let sample = $state<HTMLElement>();

	$effect(() => {
		const address = url;
		if (!address || !sample || typeof FontFace === 'undefined') return;
		let gone = false;
		const load = () => void register(address).then((alias) => !gone && (loaded = alias));
		if (typeof IntersectionObserver === 'undefined') {
			load();
			return () => (gone = true);
		}
		const watch = new IntersectionObserver((entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return;
			watch.disconnect();
			load();
		});
		watch.observe(sample);
		return () => {
			gone = true;
			watch.disconnect();
		};
	});
</script>

<span bind:this={sample} class="inline-flex min-w-0 items-center gap-2 rounded-md border-(length:--border-width) border-border bg-background px-2 py-1">
	<span class="text-lg leading-none" style={loaded ? `font-family: "${loaded}"` : undefined} aria-hidden="true">Aa</span>
	<span class="min-w-0">
		<span class="block truncate text-xs font-medium">{family}</span>
		{#if detail}<span class="block truncate text-[11px] text-muted-foreground">{detail}</span>{/if}
	</span>
</span>
