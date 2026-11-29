<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import AddSources from '#lib/components/studio/sources/AddSources.svelte';
	import SourceList from '#lib/components/studio/sources/SourceList.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * What the brand already has: a website, guidelines, logo files, photos, fonts, profiles, added
	 * through the studio's own form and read at once. As soon as something is being read the guide
	 * moves on by itself; opened again from the Adopt screen, it stays until the person is done.
	 */
	let { guide }: { guide: Guide } = $props();

	const studio = $derived(guide.studio);
	const has = $derived(studio.state.sources.length > 0);
</script>

<div class="grid gap-8">
	<Question
		title={guide.adding ? 'What else does the brand have?' : 'What does the brand already have?'}
		why="The website is the best start. Guidelines, logo files, photos and fonts make the reading surer."
	/>
	<AddSources {studio} idPrefix="guide" />
	{#if has}<SourceList {studio} limit={4} />{/if}
	<div class="flex flex-wrap items-center gap-3">
		{#if guide.adding}
			<Button variant="outline" onclick={() => (guide.adding = false)}>That is everything<ArrowRight aria-hidden="true" /></Button>
		{:else if !studio.state.draft && !has}
			<Button variant="ghost" onclick={() => guide.setWay('idea')}>There is only an idea</Button>
		{/if}
	</div>
</div>
