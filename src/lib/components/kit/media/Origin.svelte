<script lang="ts">
	import { CONFIDENT, type Draft } from '#lib/brand.ts';
	import type { Source } from '#lib/intake.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { kitReason } from '#lib/components/kit/words/words.ts';

	/**
	 * One quiet line under a decision that says where it came from: read from the brand's own
	 * material (which sources, how sure), stated by the person, or proposed and picked, with the
	 * reason it was proposed.
	 */
	let { draft, area, sources }: { draft: Draft; area: 'imagery' | 'motion'; sources: Source[] } = $props();

	const origin = $derived(draft.origins?.[area]);
	const reason = $derived(draft.reasons[area]);
	const team = useTeam();
	const why = $derived(kitReason(reason?.reason, draft, team()));
	const names = $derived(
		(origin?.sources ?? []).map((id) => sources.find((source) => source.id === id)?.name).filter((name): name is string => Boolean(name))
	);
</script>

<p class="text-sm text-muted-foreground">
	{#if origin?.from === 'captured'}
		Read from {names.length ? names.join(', ') : 'the brand’s own material'}{origin.note ? `: ${origin.note}` : '.'}
		{#if origin.confidence < CONFIDENT}<span class="text-foreground">Not certain yet{team() ? '; worth a look in the studio' : ''}.</span>{/if}
	{:else if origin?.from === 'person'}
		Set by the brand team{origin.note ? `: ${origin.note}` : '.'}
	{:else if reason}
		Chosen as “{reason.title}”{why ? `: ${why}` : '.'}
	{/if}
</p>
