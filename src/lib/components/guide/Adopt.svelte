<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import WandSparkles from '@lucide/svelte/icons/wand-sparkles';
	import { adoptReadiness, tally } from '#lib/components/studio/sources/describe.ts';
	import SourceList from '#lib/components/studio/sources/SourceList.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import ChoiceTile from './ChoiceTile.svelte';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * The step from the material to the brand: `adopt_brand` turns what was read into decisions.
	 * The answer is one large tile; what was read waits behind a disclosure, and another source can
	 * still be added first. While adoption runs the studio names it as busy, so the guide shows the
	 * wait by itself.
	 */
	let { guide }: { guide: Guide } = $props();

	const studio = $derived(guide.studio);
	const readiness = $derived(adoptReadiness(studio.state.sources));
	const started = $derived(Boolean(studio.state.draft));
	const counts = $derived(tally(studio.state.sources));
	const read = $derived(counts.read);
	/** Never "everything" while a source could not be read: the heading then says how many were. */
	const title = $derived(
		counts.failed
			? `${counts.read} of ${counts.total} sources read; ${counts.failed} could not be read. ${started ? 'Adopt what was read too?' : 'Turn what was read into the brand?'}`
			: started
				? 'More was read. Adopt it too?'
				: 'Everything is read. Turn it into the brand?'
	);
</script>

<div class="grid gap-6">
	<Question
		{title}
		why="What is clear becomes a decision, marked as read from your material. What is unclear comes back as a question."
	/>
	<div class="grid md:max-w-xl" data-rise style:--rise="1">
		<ChoiceTile
			kind="button"
			emphasis
			icon={WandSparkles}
			title="Adopt the brand"
			line="Colours, type, shape, voice and the logo, read from {read === 1 ? 'one source' : `${read} sources`}."
			disabled={!readiness.ready || studio.isBusy()}
			onclick={() => studio.act('adopt_brand', {})}
		/>
	</div>
	<div class="flex flex-wrap items-center gap-x-4 gap-y-3" data-rise style:--rise="2">
		<Button variant="ghost" onclick={() => (guide.adding = true)}><Plus aria-hidden="true" />Add another source</Button>
	</div>
	<details class="max-w-3xl" data-rise style:--rise="3">
		<summary class="w-fit cursor-pointer rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring">What was read</summary>
		<div class="mt-3"><SourceList {studio} heading="Read" limit={6} /></div>
	</details>
</div>
