<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { Competitor } from '#lib/brand.ts';
	import CompetitorRows from '#lib/components/studio/foundation/CompetitorRows.svelte';
	import { SECTIONS } from '#lib/components/studio/foundation/foundation.ts';
	import PersonalityWords from '#lib/components/studio/foundation/PersonalityWords.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Answer } from './answer.svelte.ts';
	import Drafts from './Drafts.svelte';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * A strategy section that is a list: the competitors with their colours, or the words of the
	 * brand's personality, in the studio's own editors. Where the server has a model, three lists
	 * can be written and one taken.
	 */
	let { guide, id }: { guide: Guide; id: 'strategy:competitors' | 'strategy:personality' } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	// svelte-ignore state_referenced_locally
	const field = id === 'strategy:competitors' ? 'competitors' : 'personality';
	const section = SECTIONS[field];
	// svelte-ignore state_referenced_locally
	const rows = field === 'competitors' ? new Answer<Competitor[]>(guide, field, studio.state.draft?.strategy.competitors ?? []) : null;
	// svelte-ignore state_referenced_locally
	const words = field === 'personality' ? new Answer<string[]>(guide, field, studio.state.draft?.strategy.personality ?? []) : null;
	const answer = (rows ?? words)!;

	const QUESTIONS = {
		competitors: { title: 'Who are the closest alternatives?', why: 'Two to five, with their main colours. The colour step places the brand close to them or apart.' },
		personality: { title: 'If the brand were a person, what would it be like?', why: 'Three to five adjectives. Typeface, shape and voice are chosen from them.' }
	} as const;
</script>

<div class="grid gap-6">
	<Question eyebrow={section.title} {...QUESTIONS[field]} />
	<div class="grid max-w-3xl gap-3" data-rise style:--rise="1">
		<p id="guide-asks" class="text-sm text-pretty text-muted-foreground"><span class="font-medium">Another brand answered:</span> {section.example}</p>
		{#if rows}
			<CompetitorRows rows={rows.value} set={(value) => rows.set(value)} save={() => void rows.save()} id="guide-answer" describedby="guide-asks" />
		{:else if words}
			<PersonalityWords words={words.value} set={(value) => words.set(value)} save={() => void words.save()} id="guide-answer" describedby="guide-asks" />
		{/if}
		{#if answer.problem}<p class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{answer.problem}</p>{/if}
	</div>
	<div class="flex flex-wrap items-center gap-3" data-rise style:--rise="2">
		<Button size="lg" variant={answer.drafting.open ? 'outline' : 'default'} disabled={answer.saving || answer.empty} onclick={() => answer.save()} class="max-sm:w-full">
			{#if answer.saving}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Saving…{:else}Save and continue<ArrowRight aria-hidden="true" />{/if}
		</Button>
	</div>
	{#if studio.state.agent}
		{#if rows}
			<Drafts answer={rows} label="competitors" editorId="guide-answer" lang={draft?.language} />
		{:else if words}
			<Drafts answer={words} label="personality" editorId="guide-answer" lang={draft?.language} />
		{/if}
	{/if}
</div>
