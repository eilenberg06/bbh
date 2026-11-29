<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { onMount } from 'svelte';
	import { at } from '#lib/at.ts';
	import ValuesTable from '#lib/components/brand/ValuesTable.svelte';
	import { valueFindings } from '#lib/components/studio/foundation/foundation.ts';
	import { writeValues } from '#lib/components/studio/foundation/suggest.ts';
	import ValuesEditor from '#lib/components/studio/foundation/ValuesEditor.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * The values: candidates to tick five or six of, in the studio's own table. With nothing on the
	 * table and a model on the server the candidates are written straight away (once; the screen
	 * waits meanwhile); without a model the person writes the values into the same table.
	 */
	let { guide }: { guide: Guide } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const decided = $derived(draft?.chosen.values);
	const candidates = $derived(draft?.candidates.length ?? 0);
	const remarks = $derived(valueFindings(studio.state.findings));

	onMount(() => {
		if (!studio.state.agent || candidates || decided || guide.hasTried('step:values')) return;
		guide.tried = [...guide.tried, 'step:values'];
		// The studio's `busy` names it while it runs, so the guide shows the wait.
		writeValues(studio).catch((e) => (studio.error = e instanceof Error ? e.message : String(e)));
	});
</script>

<div class="grid gap-8">
	{#if !draft}
		<Question title="The values come once a brand is started" />
	{:else if decided && !candidates}
		<Question eyebrow="Values" title="What {draft.name} stands for" why="These are decided. The look and the voice are chosen from their keywords." />
		<div class="@container" lang={draft.language}><ValuesTable values={decided} /></div>
		<div><Button variant="outline" href={at('/studio?view=values')}>Change them in the studio<ArrowRight aria-hidden="true" /></Button></div>
	{:else}
		<Question
			eyebrow="Values"
			title="Which five or six values does the brand stand for?"
			why={candidates
				? 'Tick the ones that are truly this brand, reword them as you like, or add your own.'
				: 'Write each with what it means here and three to five keywords: typeface, colour and voice are chosen from them.'}
		/>
		<ValuesEditor {studio} changing={!!decided} byValue={remarks.byValue} onclose={() => guide.resume()} />
	{/if}
</div>
