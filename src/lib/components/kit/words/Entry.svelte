<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * One entry of an editorial page: a side-head in the margin, the text in a readable measure
	 * beside it, and, in small type underneath, where it came from. On a phone the side-head sits
	 * above the text.
	 */
	let { label, from, children }: { label: string; from?: string; children: Snippet } = $props();
</script>

<div class="grid gap-x-10 gap-y-2 border-t border-border py-7 break-inside-avoid @3xl:grid-cols-[10rem_minmax(0,1fr)]">
	<p class="eyebrow pt-1.5 text-muted-foreground">{label}</p>
	<div class="min-w-0">
		{@render children()}
		{#if from}<p class="mt-3 max-w-[62ch] text-sm/6 text-muted-foreground">{from}</p>{/if}
	</div>
</div>
