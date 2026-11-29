<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import WandSparkles from '@lucide/svelte/icons/wand-sparkles';
	import { adoptReadiness } from '#lib/components/studio/sources/describe.ts';
	import SourceList from '#lib/components/studio/sources/SourceList.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * The step from the material to the brand: `adopt_brand` turns what was read into decisions.
	 * While it runs the studio names it as busy, so the guide shows the wait by itself. Another
	 * source can still be added first.
	 */
	let { guide }: { guide: Guide } = $props();

	const studio = $derived(guide.studio);
	const readiness = $derived(adoptReadiness(studio.state.sources));
	const started = $derived(Boolean(studio.state.draft));
</script>

<div class="grid gap-8">
	<Question
		title={started ? 'More was read. Adopt it too?' : 'Everything is read. Turn it into the brand?'}
		why="What is clear becomes a decision, marked as read from your material. What is unclear comes back as a question with options."
	/>
	<SourceList {studio} heading="Read" limit={4} />
	<div class="flex flex-wrap items-center gap-3">
		<Button size="lg" disabled={!readiness.ready || studio.isBusy()} onclick={() => studio.act('adopt_brand', {})} class="max-sm:w-full">
			<WandSparkles aria-hidden="true" />Adopt the brand
		</Button>
		<Button variant="ghost" onclick={() => (guide.adding = true)}><Plus aria-hidden="true" />Add another source</Button>
	</div>
</div>
