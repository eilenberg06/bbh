<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import type { Starter } from './connect.ts';

	/** Prompts to begin with, in the brand's own terms, each to copy into Claude once it is connected. */
	let { starters }: { starters: Starter[] } = $props();
</script>

<ul class="grid gap-4 lg:grid-cols-3">
	{#each starters as starter (starter.id)}
		<li class="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm">
			<p class="heading text-lg/tight">{starter.title}</p>
			<blockquote class="flex-1 border-s-2 border-primary ps-3 text-sm/relaxed">{starter.text}</blockquote>
			<div><CopyButton text={starter.text} label="Copy prompt" what={starter.title.toLowerCase()} /></div>
		</li>
	{/each}
</ul>
