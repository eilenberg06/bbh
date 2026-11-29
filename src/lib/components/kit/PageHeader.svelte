<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The head of a kit page: a small label, the title in the brand's heading face, a lead, and room
	 * for actions. A long one-word name (German has them) breaks rather than pushing the page sideways.
	 */
	let { eyebrow, title, lead, actions }: { eyebrow?: string; title: string; lead?: string; actions?: Snippet } = $props();
</script>

<header class="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-8">
	<div class="max-w-2xl min-w-0 wrap-break-word">
		{#if eyebrow}<p class="eyebrow text-muted-foreground">{eyebrow}</p>{/if}
		<h1 class="heading mt-2 text-4xl/tight hyphens-auto sm:text-5xl/tight">{title}</h1>
		{#if lead}<p class="mt-4 text-lg/7 text-muted-foreground">{lead}</p>{/if}
	</div>
	{#if actions}<div class="no-print flex flex-wrap items-center gap-2">{@render actions()}</div>{/if}
</header>
