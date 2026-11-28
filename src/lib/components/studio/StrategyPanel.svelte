<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import { STRATEGY_FIELDS, type Competitor } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import CompetitorRows from './foundation/CompetitorRows.svelte';
	import PersonalityWords from './foundation/PersonalityWords.svelte';
	import ReadingCard from './foundation/ReadingCard.svelte';
	import SectionCard from './foundation/SectionCard.svelte';
	import {
		SECTIONS,
		TEXT_FIELDS,
		capturedStrategy,
		readStrategyNote,
		sameCompetitors,
		sameText,
		sameWords,
		strategyFindings,
		strategyProgress
	} from './foundation/foundation.ts';

	/**
	 * The studio's Strategy panel: the seven sections as a form, each saved on its own with
	 * `set_strategy`. For a brand read from its material, each section says whether the material
	 * stated it, implied it (check it) or left it open, so the person corrects and completes what
	 * was read instead of starting from an empty form.
	 */
	let { studio }: { studio: Studio } = $props();

	const draft = $derived(studio.state.draft);
	const origin = $derived(capturedStrategy(draft));
	const reading = $derived(readStrategyNote(origin?.note));
	const progress = $derived(draft ? strategyProgress(draft.strategy) : { answered: 0, open: [] });
	const remarks = $derived(strategyFindings(studio.state.findings));
	const lines = $derived(
		reading.understood
			? [
					{ label: 'Stated', fields: STRATEGY_FIELDS.filter((field) => reading.basis[field] === 'stated') },
					{ label: 'Read between the lines, to check', fields: STRATEGY_FIELDS.filter((field) => reading.basis[field] === 'implied') },
					{
						label: 'Not in the material',
						fields: STRATEGY_FIELDS.filter((field) => reading.basis[field] === 'open' || reading.basis[field] === 'unbacked')
					}
				]
			: []
	);
	const done = $derived(progress.open.length === 0);
</script>

{#snippet text(field: (typeof TEXT_FIELDS)[number])}
	<SectionCard
		{studio}
		{field}
		server={draft?.strategy[field] ?? ''}
		same={sameText}
		basis={reading.basis[field]}
		quote={reading.quotes[field]}
		findings={remarks.by[field]}
	>
		{#snippet editor({ value, set, save, id, describedby, invalid })}
			<textarea
				{id}
				class="min-h-20 w-full min-w-0 rounded-md border-(length:--border-width) border-input bg-background px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none field-sizing-content placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30"
				rows="2"
				{value}
				aria-describedby={describedby}
				aria-invalid={invalid}
				oninput={(event) => set(event.currentTarget.value)}
				onkeydown={(event) => {
					if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
						event.preventDefault();
						save();
					}
				}}
			></textarea>
		{/snippet}
	</SectionCard>
{/snippet}

<div class="grid min-w-0 grid-cols-1 gap-6">
	<header class="grid gap-1">
		<p class="eyebrow text-muted-foreground">Strategy</p>
		<h2 class="heading text-2xl sm:text-3xl">Why the brand exists, for whom, and against whom</h2>
		<p class="max-w-2xl text-sm text-muted-foreground">
			Seven short answers. Everything later is argued from them: the values from the positioning and the personality,
			the colours from the competitors. Each section saves on its own.
		</p>
	</header>

	{#if !draft}
		<section class="grid justify-items-start gap-3 rounded-xl border-(length:--border-width) border-dashed border-border p-6">
			<h3 class="heading text-lg">No brand yet</h3>
			<p class="max-w-xl text-sm text-muted-foreground">
				The strategy belongs to a brand. Bring what the brand already has and adopt it, or start from an idea; then the
				sections can be filled here.
			</p>
			<Button variant="outline" onclick={() => studio.go('collect')}>Go to Collect<ArrowRight /></Button>
		</section>
	{:else}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2" role="status">
			<p class="text-sm">
				<span class="font-medium">{progress.answered} of 7 answered.</span>
				{#if !done}
					<span class="text-muted-foreground">Still open: {progress.open.map((field) => SECTIONS[field].title.toLowerCase()).join(', ')}.</span>
				{/if}
			</p>
			{#if done}
				<Button size="sm" variant="outline" onclick={() => studio.go('values')}>On to the values<ArrowRight /></Button>
			{/if}
		</div>

		{#if origin}
			<ReadingCard {studio} {origin} area="strategy" {lines} note={origin.note} />
		{/if}

		{#if remarks.other.length}
			<section class="grid gap-2 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground" aria-labelledby="strategy-other">
				<h3 id="strategy-other" class="eyebrow text-muted-foreground">Also open about the brand</h3>
				<ul class="grid gap-2">
					{#each remarks.other as finding (finding.id)}
						<li class="flex gap-2 text-sm">
							<CircleAlert class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span><span class="font-medium">{finding.title}.</span> <span class="text-muted-foreground">{finding.detail}</span></span>
						</li>
					{/each}
				</ul>
				<div><Button size="sm" variant="ghost" onclick={() => studio.go('review')}>See the ways out in Review<ArrowRight /></Button></div>
			</section>
		{/if}

		<div class="grid grid-cols-1 gap-4 2xl:grid-cols-2">
			{#each TEXT_FIELDS as field (field)}
				{@render text(field)}
			{/each}
		</div>

		<SectionCard
			{studio}
			field="competitors"
			server={draft.strategy.competitors ?? ([] as Competitor[])}
			same={sameCompetitors}
			basis={reading.basis.competitors}
			quote={reading.quotes.competitors}
			findings={remarks.by.competitors}
		>
			{#snippet editor({ value, set, save, id, describedby })}
				<CompetitorRows rows={value} {set} {save} {id} {describedby} />
			{/snippet}
		</SectionCard>

		<SectionCard
			{studio}
			field="personality"
			server={draft.strategy.personality ?? ([] as string[])}
			same={sameWords}
			basis={reading.basis.personality}
			quote={reading.quotes.personality}
			findings={remarks.by.personality}
		>
			{#snippet editor({ value, set, save, id, describedby })}
				<PersonalityWords words={value} {set} {save} {id} {describedby} />
			{/snippet}
		</SectionCard>

		{#if done}
			<div class="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-4 text-sm">
				<p class="min-w-0 flex-1">All seven sections are answered. Next come the values the brand keeps.</p>
				<Button onclick={() => studio.go('values')}>On to the values<ArrowRight /></Button>
			</div>
		{/if}
	{/if}
</div>
