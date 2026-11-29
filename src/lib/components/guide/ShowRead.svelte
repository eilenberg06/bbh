<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import { at } from '#lib/at.ts';
	import { AREAS, STRATEGY_FIELDS, type Draft, type Step } from '#lib/brand.ts';
	import FontStatus from '#lib/components/brand/FontStatus.svelte';
	import { describe } from '#lib/components/brand/kit.ts';
	import Frame from '#lib/components/kit/applications/Frame.svelte';
	import Piece from '#lib/components/kit/applications/Piece.svelte';
	import { applicationOf, picturesOf, wordsOf, type Brand } from '#lib/components/kit/applications/applications.ts';
	import { typeScale } from '#lib/components/kit/typography/scale.ts';
	import { specimenDraft } from '#lib/components/studio/steps/describe.ts';
	import { lookSoFar } from '#lib/look-so-far.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import ChoiceTile from './ChoiceTile.svelte';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * Once after adopting: what was read, as one large piece in the brand's look (a landing page in
	 * its colours, faces and words), and a short list of what was decided from the material. "Looks
	 * right" goes on to the questions; "Something is off" opens the studio's review, where every
	 * reading can be looked at.
	 */
	let { guide, mode }: { guide: Guide; mode: 'light' | 'dark' } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const look = $derived(lookSoFar(draft, studio.state.preview?.look));
	const app = applicationOf('landing')!;
	const brand = $derived<Brand | null>(
		draft
			? {
					name: draft.name,
					words: wordsOf(specimenDraft(draft), studio.state.sources),
					logos: null,
					pictures: picturesOf(studio.state.sources, at).slice(0, 4),
					scale: typeScale(look.fonts),
					look,
					mode
				}
			: null
	);

	function lineOf(draft: Draft, area: (typeof AREAS)[number]): string {
		if (area === 'strategy') {
			const answered = STRATEGY_FIELDS.filter((field) => draft.strategy[field]?.length).length;
			return `${answered} of ${STRATEGY_FIELDS.length} sections`;
		}
		if (area === 'logo') return 'taken from the material';
		return describe(draft, area as Step) ?? '';
	}

	/** What the material decided, area by area, as the studio's Adopt card names it. */
	const read = $derived(
		draft
			? AREAS.filter((area) => draft.origins?.[area]?.from === 'captured' && (area === 'strategy' ? true : draft.chosen[area] !== undefined)).map((area) => ({
					area,
					name: VIEW_NAMES[area],
					line: lineOf(draft, area)
				}))
			: []
	);
	const logo = $derived(studio.state.logo ? at(studio.state.logo) : null);
</script>

<div class="grid gap-6">
	<Question
		title={draft ? `Is this ${draft.name}?` : 'Nothing was read yet'}
		why="Nothing is final: every reading can be changed, and the unsure ones are asked next."
	/>

	{#if draft && brand}
		<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" data-rise style:--rise="1">
			<Frame {app} label="A landing page of {draft.name} in the look that was read">
				<div lang={draft.language} class="contents"><Piece name={app.name} {brand} /></div>
			</Frame>

			<div class="grid min-w-0 gap-4">
				{#if logo}
					<div class="grid place-items-center rounded-lg border-(length:--border-width) border-border bg-card p-5">
						<img src={logo} alt="The logo of {draft.name}" class="max-h-20 max-w-full object-contain" />
					</div>
				{/if}
				{#if read.length}
					<ul class="grid gap-2">
						{#each read as entry (entry.area)}
							<li class="flex gap-2 text-sm">
								<Check class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
								<span class="min-w-0 break-words">
									<span class="font-medium">{entry.name}</span>{#if entry.line}<span class="text-muted-foreground" lang={draft.language}>: {entry.line}</span>{/if}
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-muted-foreground">The material decided nothing by itself; each step is asked next.</p>
				{/if}
			</div>
		</div>

		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-4xl" data-rise style:--rise="2">
			<ChoiceTile
				kind="button"
				data-answer="yes"
				emphasis
				icon={Check}
				title="Yes, that is it"
				line="On to what is still open."
				onclick={() => {
					guide.markSeen('show-read');
					guide.resume();
				}}
			/>
			<ChoiceTile kind="link" data-answer="no" href={at('/studio?view=review')} icon={ArrowRight} title="Something is off" line="Every reading, to look at and change, in the studio." />
		</div>

		<!-- Under the answer: a face shown in a stand-in is said, without competing with the tiles. -->
		<FontStatus state={studio.state} upload={at('/studio?view=collect')} class="max-w-3xl" />
	{/if}
</div>
