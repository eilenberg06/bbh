<script lang="ts">
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import Brief from '#lib/components/kit/words/Brief.svelte';
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import Rules from '#lib/components/kit/words/Rules.svelte';
	import Samples from '#lib/components/kit/words/Samples.svelte';
	import Words from '#lib/components/kit/words/Words.svelte';
	import { fileSlug, kitReason, materialTexts, voiceBrief, whereFrom, wordLists } from '#lib/components/kit/words/words.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Voice page: how the brand speaks. Its sample lines set as a real headline, paragraph
	 * and button; its traits as rules with a do and a don't; the words its material says to use or
	 * avoid; and a brief to hand to a writer or a model.
	 */
	let { data }: PageProps = $props();
	const team = useTeam();

	const draft = $derived(data.draft);
	const voice = $derived(draft?.chosen.voice);
	const words = $derived(wordLists(materialTexts(draft, data.sources)));
	const brief = $derived(draft ? voiceBrief(draft, words) : '');
	const from = $derived(whereFrom(draft?.origins?.voice, data.sources, team()));
	// An adopted voice's reason and its origin often quote the same sentence of the material: say it once.
	const said = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
	const reason = $derived.by(() => {
		const given = draft?.reasons.voice;
		const note = draft?.origins?.voice?.note;
		if (!given || !from || !note) return given;
		const quote = said(note).slice(0, 60);
		return quote && said(given.reason).includes(quote) ? undefined : given;
	});
	// A reason that compares with competitors is the team's working material, not the brand's page.
	const shownReason = $derived.by(() => {
		if (!reason || !draft) return reason;
		return { title: reason.title, reason: kitReason(reason.reason, draft, team()) };
	});
	const waiting = $derived(draft?.options.voice?.length ?? 0);
	const slug = $derived(fileSlug(draft?.name ?? ''));
	const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
	const lead = $derived.by(() => {
		if (!voice?.traits.length) return 'How the brand speaks, with lines to write by.';
		// As written, and joined by a sign rather than "and": a German voice keeps its own words and case.
		const traits = [...new Set(voice.traits.map((t) => t.trait.trim()).filter(Boolean))].join(' · ');
		return `${traits}. How ${draft?.name} speaks, with lines to write by and a brief to hand on.`;
	});
	// Where the material is, for the note under the words when it names none.
	const sourced = $derived(data.sources.filter((source) => source.status === 'read').length);
</script>

<svelte:head>
	<title>Voice · {draft?.name ?? 'Brand kit'}</title>
</svelte:head>

<div class="@container">
	{#if !draft}
		<PageHeader eyebrow="Voice" title="How the brand speaks" lead="The voice as rules to write by, with sample lines and a brief for writers and models." />
		<Missing title="No brand has been started yet." view="start" tool="start_brand">
			Start with the material the brand already has, or with an idea in a few sentences. The voice is decided after the look, and appears here with its rules and samples.
		</Missing>
	{:else}
		<PageHeader eyebrow="Voice" title="How {draft.name} speaks" {lead}>
			{#snippet actions()}
				{#if voice}<CopyButton text={brief} label="Copy the writing brief" />{/if}
			{/snippet}
		</PageHeader>

		{#if !voice}
			<div class="mb-14">
				{#if waiting}
					<Missing title="{waiting} voices are on the table, none is picked yet." view="voice" tool="choose">
						{list(draft.options.voice?.map((option) => `${option.label} “${option.title}”`) ?? [])}. Once one is picked, its traits, rules and sample lines are set here.
					</Missing>
				{:else}
					<Missing title="The voice is not decided yet." view="voice" tool="propose_voice">
						Three voices are proposed, each as a few traits with a rule and the same three lines: a headline, a paragraph and a button. The one picked is set here as the rules to write by.
					</Missing>
				{/if}
			</div>
		{:else}
			{#if draft.stale.includes('voice')}
				<p class="mb-8 max-w-[62ch] text-sm/6 text-muted-foreground">
					Marked for a second look: an earlier decision changed after the voice was picked.
					{#if team()}<a class="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground" href={at('/studio?view=voice')}>Look again in the studio</a>{/if}
				</p>
			{/if}

			<Section id="samples" title="In its own words" note="The same three lines every voice is asked to write: a headline, the paragraph under it, and the button that ends it.">
				<Samples {voice} name={draft.name} lang={draft.language} />
				{#if shownReason || from}
					<p class="mt-6 max-w-[62ch] text-sm/6 text-muted-foreground">
						{#if shownReason}Picked as “{shownReason.title}”{shownReason.reason ? `: ${shownReason.reason}` : '.'}{/if}
						{#if from}{shownReason ? ' ' : ''}{from}{/if}
					</p>
				{/if}
			</Section>

			<Section id="rules" title="Rules to write by" note="Each trait of the voice, as a rule, cut into what to do and what not to.">
				<Rules traits={voice.traits} lang={draft.language} />
			</Section>
		{/if}

		<!-- The public reads what the material names; that nothing is named is only news to the team. -->
		{#if words.use.length || words.avoid.length || team()}
		<Section
			id="words"
			title="Words"
			note={words.use.length || words.avoid.length
				? 'Words the brand’s own material says to use or to avoid, with the sentence that says so.'
				: 'Words the brand’s material asks for or rules out, with the sentence that says so.'}
		>
			{#if words.use.length || words.avoid.length}
				<Words use={words.use} avoid={words.avoid} />
			{:else}
				<Missing
					compact
					title={sourced
						? `None of the ${sourced === 1 ? 'source' : `${sourced} sources`} read so far names words to use or to avoid. If the brand has such a list, add it as a text source.`
						: 'No material names words to use or to avoid. If the brand has such a list, add it as a text source.'}
					view="collect"
				/>
			{/if}
		</Section>
		{/if}

		{#if voice}
			<Section id="brief" title="Brief for writers and models" note="Everything above in one text, to paste into a brief, a style guide, or the instructions of a model that writes for {draft.name}.">
				<Brief text={brief} name="{slug}-voice.md" />
			</Section>
		{/if}
	{/if}
</div>
