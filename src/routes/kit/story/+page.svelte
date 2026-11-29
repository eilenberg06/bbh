<script lang="ts">
	import { STRATEGY_FIELDS } from '#lib/brand.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import Competitors from '#lib/components/kit/words/Competitors.svelte';
	import Download from '#lib/components/kit/words/Download.svelte';
	import Entry from '#lib/components/kit/words/Entry.svelte';
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import Values from '#lib/components/kit/words/Values.svelte';
	import { STRATEGY_NAMES, answered, fileSlug, storyText, valuesText, whereFrom } from '#lib/components/kit/words/words.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Story page: why the brand exists, what it sets out to do and for whom, where it
	 * stands among its competitors, its personality, and the values, set as an editorial page in
	 * the brand's own faces. What is not written yet says so, and where to write it.
	 */
	let { data }: PageProps = $props();
	// The comparison with competitors and how sure a reading was are the team's working material,
	// not something a brand publishes about itself.
	const team = useTeam();

	const draft = $derived(data.draft);
	const s = $derived(draft?.strategy ?? {});
	const open = $derived(STRATEGY_FIELDS.filter((field) => !answered(s).includes(field)));
	const strategyFrom = $derived(whereFrom(draft?.origins?.strategy, data.sources, team()));
	const valuesFrom = $derived(whereFrom(draft?.origins?.values, data.sources, team()));
	const values = $derived(draft?.chosen.values ?? []);
	// The brand's own words are marked with their language, so they are read out and hyphenated right.
	const lang = $derived(draft?.language);
	const slug = $derived(fileSlug(draft?.name ?? ''));
	const story = $derived(draft ? storyText(draft, !team()) : '');
	const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
</script>

<svelte:head>
	<title>Story · {draft?.name ?? 'Brand kit'}</title>
</svelte:head>

{#snippet notYet(field: (typeof STRATEGY_FIELDS)[number])}
	<Missing compact title="{STRATEGY_NAMES[field]}: not written yet." view="strategy" />
{/snippet}

<div class="@container">
	{#if !draft}
		<PageHeader eyebrow="Story" title="The brand’s story" lead="Why the brand exists, who it is for, who it stands next to, and the values it follows." />
		<Missing title="No brand has been started yet." view="start" tool="start_brand">
			Start with the material the brand already has, or with an idea in a few sentences. The story fills in here as its strategy and values are decided.
		</Missing>
	{:else}
		<PageHeader eyebrow="Story" title="Why {draft.name} exists" lead="The thinking behind {draft.name}: what it is for, whom it serves, who stands next to it, and the values everything else follows from.">
			{#snippet actions()}
				{#if answered(s).length || values.length}
					<CopyButton text={story} label="Copy the story" />
					<Download text={story} name="{slug}-story.md" label="Download as Markdown" />
				{/if}
			{/snippet}
		</PageHeader>

		{#if open.length}
			<div class="mb-12">
				<Missing
					title={open.length === STRATEGY_FIELDS.length
						? 'The strategy is not written yet.'
						: `${open.length} of ${STRATEGY_FIELDS.length} sections ${open.length === 1 ? 'is' : 'are'} still open: ${list(open.map((field) => STRATEGY_NAMES[field].toLowerCase()))}.`}
					view="strategy"
					tool="set_strategy"
				>
					{#if open.length === STRATEGY_FIELDS.length}
						Seven short sections: purpose, mission, vision, audience, positioning, competitors and personality. Each is written once and appears here as it is saved.
					{:else}
						Each section appears here as soon as it is saved. Nothing on this page is filled in for the brand.
					{/if}
				</Missing>
			</div>
		{/if}

		{#if strategyFrom}<p class="-mt-4 mb-10 max-w-[62ch] text-sm/6 text-muted-foreground">{strategyFrom}</p>{/if}

		<!-- With nothing written, the block above says it all; seven empty sections would only repeat it. -->
		{#if open.length < STRATEGY_FIELDS.length}
			<Section id="purpose" title="Purpose" note="Why the brand exists, beyond what it sells.">
				{#if s.purpose}
					<blockquote class="border-s-2 border-primary ps-5 @3xl:ps-8">
						<p {lang} class="heading max-w-[26ch] text-3xl/[1.15] text-pretty @3xl:text-5xl/[1.08]">{s.purpose}</p>
					</blockquote>
				{:else}
					{@render notYet('purpose')}
				{/if}
			</Section>

			<Section id="direction" title="Mission, vision, audience" note="What it does every day, the world it works towards, and the people it does it for.">
				<div class="border-b border-border">
					<Entry label="Mission">
						{#if s.mission}<p {lang} class="max-w-[60ch] text-xl/8 text-pretty">{s.mission}</p>{:else}{@render notYet('mission')}{/if}
					</Entry>
					<Entry label="Vision">
						{#if s.vision}<p {lang} class="max-w-[60ch] text-xl/8 text-pretty">{s.vision}</p>{:else}{@render notYet('vision')}{/if}
					</Entry>
					<Entry label="Audience">
						{#if s.audience}<p {lang} class="max-w-[60ch] text-xl/8 text-pretty">{s.audience}</p>{:else}{@render notYet('audience')}{/if}
					</Entry>
				</div>
			</Section>

			<Section id="positioning" title="Positioning" note={team() ? `Where ${draft.name} stands, and next to whom.` : `Where ${draft.name} stands.`}>
				{#if s.positioning}
					<p {lang} class="max-w-[60ch] text-xl/8 text-pretty">{s.positioning}</p>
				{:else}
					{@render notYet('positioning')}
				{/if}
				{#if team()}
					<h3 class="eyebrow mt-10 mb-3 text-muted-foreground">Next to whom</h3>
					{#if s.competitors?.length}
						<Competitors name={draft.name} competitors={s.competitors} anchor={draft.chosen.colors?.recipe.anchor} />
					{:else}
						{@render notYet('competitors')}
					{/if}
				{/if}
			</Section>

			<Section id="personality" title="Personality" note="If {draft.name} were a person, this is how it would come across.">
				{#if s.personality?.length}
					<ul {lang} class="flex flex-wrap items-baseline gap-x-8 gap-y-2 @3xl:gap-x-10">
						{#each s.personality as trait, i (i)}
							<li class="heading max-w-full min-w-0 text-3xl/tight wrap-break-word hyphens-auto @3xl:text-4xl/tight">{trait}</li>
						{/each}
					</ul>
				{:else}
					{@render notYet('personality')}
				{/if}
			</Section>
		{/if}

		<Section id="values" title="Values" note={valuesFrom ?? 'What the brand holds to. Every later decision, from the typeface to the logo, is checked against them.'}>
			{#snippet actions()}
				{#if values.length}<CopyButton text={valuesText(values)} label="Copy as table" />{/if}
			{/snippet}
			{#if values.length}
				{#if draft.stale.includes('values')}
					<p class="mb-4 text-sm/6 text-muted-foreground">Marked for a second look: the strategy changed after these were approved.</p>
				{/if}
				<Values {values} {lang} />
			{:else if draft.candidates.length}
				<Missing title="{draft.candidates.length} candidates are waiting to be approved." view="values" tool="set_values">
					Five or six of them become the values: {list(draft.candidates.map((candidate) => candidate.value))}.
				</Missing>
			{:else}
				<Missing title="The values are not decided yet." view="values" tool="propose_values">
					Eight to ten candidates are proposed from the strategy, and five or six of them are approved. They appear here as a table: value, what it means, keywords.
				</Missing>
			{/if}
		</Section>
	{/if}
</div>
