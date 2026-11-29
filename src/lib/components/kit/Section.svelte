<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A section of a kit page, with an anchor so it can be linked to: heading, an optional note, the content. */
	let { id, title, note, actions, children }: { id: string; title: string; note?: string; actions?: Snippet; children: Snippet } = $props();
</script>

<section {id} class="mb-14 scroll-mt-20">
	<div class="mb-5 flex flex-wrap items-end justify-between gap-3">
		<div class="max-w-2xl min-w-0 wrap-break-word">
			<h2 class="heading text-2xl/tight">{title}</h2>
			{#if note}<p class="mt-1.5 text-muted-foreground">{note}</p>{/if}
		</div>
		{#if actions}<div class="no-print flex items-center gap-2">{@render actions()}</div>{/if}
	</div>
	{@render children()}
</section>
