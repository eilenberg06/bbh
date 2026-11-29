<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { at } from '#lib/at.ts';
	import type { Finding } from '#lib/audit.ts';
	import AlternativeCard from '#lib/components/studio/review/AlternativeCard.svelte';
	import { viewOf } from '#lib/components/studio/review/review.ts';
	import { needLine, personError, quietStale, todoOf } from '#lib/components/studio/shell/frame.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * One finding of the audit as the question of the screen: what it is, what to do, and its ways
	 * out as the options, run through `apply_fix` exactly as the studio's review runs them.
	 * "Accept as it is" keeps things as they are (`accept_finding`); for a reading the audit is not
	 * sure of it says "The reading is right". A finding the studio cannot settle by a click shows
	 * what to do and the way to the place in the studio where it is done.
	 */
	let { guide, finding, reading = false }: { guide: Guide; finding: Finding; reading?: boolean } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const view = $derived(viewOf(finding.area));
	const alternatives = $derived(finding.alternatives ?? []);
	const runnable = $derived(alternatives.some((alternative) => alternative.action));
	const todo = $derived(todoOf(finding));
	const evidence = $derived(finding.evidence ?? []);
	/** A second look on a brand that exists: the decision can simply stay. */
	const quiet = $derived(finding.id.startsWith('step-stale:') && quietStale(draft));
	const busy = $derived(studio.isBusy());

	let pending = $state<string | null>(null);
	/** What the last click did not settle, said beside the ways out. */
	let note = $state<string | null>(null);

	async function run(what: string, tool: string, input: Record<string, unknown>) {
		if (busy) return;
		pending = what;
		note = null;
		const result = await studio.act(tool, input);
		pending = null;
		if (!result) {
			note = personError(studio.error ?? 'The studio did not answer.');
			studio.error = null;
			return;
		}
		studio.notice = null;
		// Settled: the guide is on the next screen already. Still here: say so.
		const after = result.state.findings.find((entry) => entry.id === finding.id);
		if (after && !after.accepted) note = 'That is done, and this is still open. Take another way out, or accept it as it is.';
		else guide.resume();
	}
</script>

<div class="grid gap-8">
	<Question
		eyebrow={reading ? `${VIEW_NAMES[view]} · read from your material` : VIEW_NAMES[view]}
		title={needLine(finding.title)}
		why={quiet ? 'It was decided before an earlier step changed. A brand that already exists is not held to the order, so it can simply stay.' : finding.detail}
	/>

	{#if finding.accepted}
		<p class="flex items-center gap-2 text-sm"><Check class="size-4 text-primary" aria-hidden="true" />Accepted as it is.</p>
		<div><Button variant="outline" href={at('/studio?view=review')}>Look at it again in the studio<ArrowRight aria-hidden="true" /></Button></div>
	{:else}
		{#if evidence.length}
			<details class="text-sm">
				<summary class="w-fit cursor-pointer rounded-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring">
					Where it was seen ({evidence.length})
				</summary>
				<ul class="mt-2 grid gap-1 border-s-2 border-border ps-3 text-muted-foreground">
					{#each evidence as line, index (index)}<li class="break-words">{line}</li>{/each}
				</ul>
			</details>
		{/if}

		{#if todo && !quiet}
			<p class="max-w-2xl text-base text-pretty break-words"><span class="font-medium">What to do:</span> {todo}</p>
		{/if}

		{#if alternatives.length}
			<ul class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3" aria-label={runnable ? 'Ways out' : 'Advice'}>
				{#each alternatives as alternative, index (index)}
					<li class="min-w-0">
						<AlternativeCard
							{alternative}
							pending={pending === alternative.label}
							disabled={busy}
							onapply={() => run(alternative.label, 'apply_fix', { finding: finding.id, label: alternative.label })}
						/>
					</li>
				{/each}
			</ul>
		{/if}

		{#if note}<p class="rounded-md bg-muted px-3 py-2 text-sm" role="status">{note}</p>{/if}

		<div class="flex flex-wrap items-center gap-3">
			{#if !runnable}
				<Button size="lg" href={at(`/studio?view=${view}`)} class="max-sm:w-full">Do it in the studio: {VIEW_NAMES[view]}<ArrowRight aria-hidden="true" /></Button>
			{/if}
			<Button variant="outline" size={runnable ? 'default' : 'lg'} disabled={busy} onclick={() => run('accept', 'accept_finding', { finding: finding.id })} class="max-sm:w-full">
				{#if pending === 'accept'}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<Check aria-hidden="true" />{/if}
				{reading ? 'The reading is right' : quiet ? 'Keep it as it is' : 'Accept as it is'}
			</Button>
		</div>
	{/if}
</div>
