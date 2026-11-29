<script lang="ts">
	import type { Draft } from '#lib/brand.ts';
	import type { Source } from '#lib/intake.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { capturedLine, kitReason, personLine } from '#lib/components/kit/words/words.ts';

	/**
	 * One quiet line under a decision that says where it came from: read from the brand's own
	 * material (which sources, how sure), stated by the person, or proposed and picked, with the
	 * reason it was proposed.
	 */
	let {
		draft,
		area,
		sources,
		published = false
	}: { draft: Draft; area: 'imagery' | 'motion'; sources: Source[]; /** Signed off: nothing is marked unsure any more. */ published?: boolean } = $props();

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
		{capturedLine(names, origin, { team: team(), published })}
	{:else if origin?.from === 'person'}
		{personLine(origin.note, team())}
	{:else if reason}
		Chosen as “{reason.title}”{why ? `: ${why}` : '.'}
	{/if}
</p>
