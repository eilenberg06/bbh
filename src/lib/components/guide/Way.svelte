<script lang="ts">
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Store from '@lucide/svelte/icons/store';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * The first question, before anything exists: is there a brand already, or an idea? Two large
	 * choices; the answer is only remembered by the page, until a source or a brand says it.
	 */
	let { guide }: { guide: Guide } = $props();

	const WAYS = [
		{ way: 'brand', icon: Store, title: 'There is a brand', text: 'A website, guidelines, a logo, photos. We read what exists and turn it into decisions you check.' },
		{ way: 'idea', icon: Lightbulb, title: 'There is an idea', text: 'No logo, no colours yet. You say what it is; every step after comes with three options to choose from.' }
	] as const;
</script>

<div class="grid gap-8">
	<Question title="Is there a brand already, or an idea?" why="Either way you leave with a complete design system." />
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
		{#each WAYS as entry (entry.way)}
			<button
				type="button"
				class="group grid min-w-0 content-start gap-3 rounded-xl border-(length:--border-width) border-border bg-card p-6 text-start text-card-foreground shadow-sm transition-colors outline-none hover:border-primary hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring sm:p-8"
				onclick={() => guide.setWay(entry.way)}
			>
				<span class="grid size-12 place-items-center rounded-lg bg-primary text-primary-foreground" aria-hidden="true"><entry.icon class="size-6" /></span>
				<span class="heading text-2xl">{entry.title}</span>
				<span class="text-sm text-pretty text-muted-foreground">{entry.text}</span>
			</button>
		{/each}
	</div>
</div>
