<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The findings of one gate in the review, under the gate's name as a quiet label. Only gates
	 * with something to show get one; the stepper beside the panel lists every gate and where it
	 * stands, so the review does not repeat that.
	 */
	let {
		id,
		title,
		count,
		children
	}: {
		id: string;
		title: string;
		/** How many findings are shown under it. */
		count: number;
		children: Snippet;
	} = $props();
</script>

<section id="gate-{id}" class="grid scroll-mt-4 gap-3" aria-labelledby="gate-{id}-title">
	<p id="gate-{id}-title" class="flex items-baseline gap-2 text-sm font-medium text-muted-foreground">
		{title}<span class="text-xs tabular-nums">{count}<span class="sr-only"> {count === 1 ? 'finding' : 'findings'}</span></span>
	</p>
	{@render children()}
</section>
