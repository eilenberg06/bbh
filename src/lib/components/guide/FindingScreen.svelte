<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { at } from '#lib/at.ts';
	import type { Alternative, Finding } from '#lib/audit.ts';
	import { viewOf } from '#lib/components/studio/review/review.ts';
	import { needLine, personError, quietStale, todoOf, withoutTools } from '#lib/components/studio/shell/frame.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import { cn } from '#lib/utils.ts';
	import ChoiceGroup from './ChoiceGroup.svelte';
	import ChoiceTile from './ChoiceTile.svelte';
	import type { Guide } from './guide.svelte.ts';
	import NoneField from './NoneField.svelte';
	import Question from './Question.svelte';
	import { Rethink } from './rethink.svelte.ts';
	import RethinkNote from './RethinkNote.svelte';
	import { detailParts, optionLine } from './screens.ts';

	/**
	 * One finding of the audit as the question of the screen: the problem as the heading, what was
	 * seen in plain words (the lines quoted from the material wait behind "Show what was read"),
	 * what to do in one sentence, and the ways out as large tiles, run through `apply_fix` exactly
	 * as the studio's review runs them, after the person marks one and takes it. A finding with no
	 * way out that runs here has one tile: to the place in the studio where it is fixed. Keeping
	 * things as they are (`accept_finding`) is a quiet button under it all, and a finding that holds
	 * the sign-off says plainly that it cannot be accepted or put off. Where the server has a model,
	 * the person can also say what they would do instead.
	 */
	let { guide, finding }: { guide: Guide; finding: Finding; mode?: 'light' | 'dark' } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const view = $derived(viewOf(finding.area));
	const runnable = $derived((finding.alternatives ?? []).filter((alternative) => alternative.action));
	const advice = $derived((finding.alternatives ?? []).filter((alternative) => !alternative.action));
	const todo = $derived(todoOf(finding));
	const evidence = $derived(finding.evidence ?? []);
	const parts = $derived(detailParts(finding.detail));
	/** A second look on a brand that exists: the decision can simply stay. */
	const quiet = $derived(finding.id.startsWith('step-stale:') && quietStale(draft));
	const blocking = $derived(finding.severity === 'blocker');
	const busy = $derived(studio.isBusy());

	let selected = $state(-1);
	let pending = $state<string | null>(null);
	/** What the last click did not settle, said beside the ways out. */
	let note = $state<string | null>(null);

	async function run(what: string, tool: string, input: Record<string, unknown>) {
		if (busy) return;
		pending = what;
		note = null;
		const result = await guide.answer(() => studio.act(tool, input));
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

	const picked = $derived<Alternative | undefined>(runnable[selected]);
	const take = () => picked && run(picked.label, 'apply_fix', { finding: finding.id, label: picked.label });

	// ---------- in the person's own words ----------

	const asks = $derived(Boolean(studio.state.agent) && view !== 'review' && view !== 'collect' && !finding.accepted);
	// svelte-ignore state_referenced_locally
	const rethink = new Rethink(guide, () => JSON.stringify([finding.id, draft?.options, studio.state.findings.find((entry) => entry.id === finding.id)?.accepted]));
	const send = (text: string) =>
		rethink.ask(
			`About “${needLine(finding.title)}” (${VIEW_NAMES[view].toLowerCase()}): none of the ways out suggested fit. ${/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`} Please put new options on the table that settle it, or tell me what you would do. Please answer in the language we have been speaking.`
		);
</script>

<div class="grid gap-6">
	<Question eyebrow={VIEW_NAMES[view]} title={needLine(finding.title)} />

	{#if finding.accepted}
		<p class="flex items-center gap-2 text-sm"><Check class="size-4 text-primary" aria-hidden="true" />Accepted as it is.</p>
		<div><Button variant="outline" href={at('/studio?view=review')}>Look at it again in the studio<ArrowRight aria-hidden="true" /></Button></div>
	{:else}
		<div class="grid max-w-3xl gap-3" data-rise style:--rise="1">
			{#if quiet}
				<p class="text-base text-pretty">It was decided before an earlier step changed. A brand that already exists is not held to the order, so it can simply stay.</p>
			{:else}
				{#if parts.lead}<p class="text-base text-pretty break-words">{parts.lead}</p>{/if}
				{#if todo}<p class="text-base font-medium text-pretty break-words">{todo}</p>{/if}
			{/if}
			{#if parts.long || evidence.length}
				<details class="text-sm">
					<summary class="w-fit cursor-pointer rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring">Show what was read</summary>
					<div class="mt-3 grid gap-3">
						{#each parts.quotes as quote, index (index)}
							<blockquote class="border-s-2 border-primary ps-3 text-pretty break-words" lang={draft?.language}>{quote}</blockquote>
						{/each}
						{#if parts.lead.length > 280 && !parts.quotes.length}<p class="break-words text-muted-foreground">{finding.detail}</p>{/if}
						{#if evidence.length}
							<ul class="grid gap-1 text-muted-foreground">
								{#each evidence as line, index (index)}<li class="break-words">{line}</li>{/each}
							</ul>
						{/if}
					</div>
				</details>
			{/if}
		</div>

		{#if runnable.length}
			<ChoiceGroup
				label="Ways out"
				count={runnable.length}
				onselect={(i) => (selected = i)}
				class={cn('grid grid-cols-1 gap-4', runnable.length === 2 ? 'md:grid-cols-2' : runnable.length >= 3 ? 'md:grid-cols-3' : 'md:max-w-md')}
			>
				{#each runnable as alternative, i (i)}
					<div class="grid min-w-0" data-rise style:--rise={i + 2}>
						<ChoiceTile
							kind="radio"
							data-index={i}
							tabindex={i === (selected >= 0 ? selected : 0) ? 0 : -1}
							selected={i === selected}
							quiet={selected >= 0 && i !== selected}
							busy={pending === alternative.label}
							disabled={busy && pending !== alternative.label}
							letter={alternative.label}
							title={alternative.title}
							line={optionLine(withoutTools(alternative.note ?? ''), 140)}
							onclick={() => (selected = i)}
						>
							{#snippet visual()}
								{#if alternative.swatches?.length}
									<span class="flex h-24 sm:h-28">
										{#each alternative.swatches as swatch, index (index)}
											<span class="flex flex-1 items-end p-2" style:background-color={swatch}>
												<span class="rounded bg-background/85 px-1.5 py-0.5 font-mono text-[10px] text-foreground uppercase">{swatch}</span>
											</span>
										{/each}
									</span>
								{/if}
							{/snippet}
						</ChoiceTile>
					</div>
				{/each}
			</ChoiceGroup>
			<div data-rise style:--rise={runnable.length + 2}>
				<Button size="lg" class="max-sm:w-full sm:min-w-56" disabled={!picked || busy} onclick={take}>
					{#if picked && pending === picked.label}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Applying…
					{:else if picked}<Check aria-hidden="true" />Take {picked.label}
					{:else}Pick a way out above{/if}
				</Button>
			</div>
		{:else}
			<div class="grid md:max-w-md" data-rise style:--rise="2">
				<ChoiceTile kind="link" href={at(`/studio?view=${view}`)} icon={ArrowRight} title="Fix it in the studio" line="{VIEW_NAMES[view]}: everything this needs is there." />
			</div>
		{/if}

		{#if advice.length}
			<ul class="grid max-w-3xl gap-1.5 text-sm text-muted-foreground" aria-label="Advice">
				{#each advice as alternative, index (index)}
					<li class="break-words"><span class="font-medium text-foreground">{alternative.title}.</span> {withoutTools(alternative.note ?? '')}</li>
				{/each}
			</ul>
		{/if}

		{#if note}<p class="max-w-3xl rounded-md bg-muted px-3 py-2 text-sm" role="status">{note}</p>{/if}

		<div class="flex flex-wrap items-center gap-x-4 gap-y-2" data-rise style:--rise={runnable.length + 3}>
			{#if blocking}
				<p class="text-sm text-muted-foreground">This holds the sign-off, so it cannot be accepted as it is or put off.</p>
			{:else}
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50"
					disabled={busy}
					onclick={() => run('accept', 'accept_finding', { finding: finding.id })}
				>
					{#if pending === 'accept'}<LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />{/if}
					{quiet ? 'Keep it as it is' : 'Accept it as it is'}
				</button>
			{/if}
		</div>

		{#if asks}
			<div data-rise style:--rise={runnable.length + 4}>
				<NoneField
					label="None of these? Say what you would do instead."
					hint="The assistant answers here, and puts new options on the table where that settles it."
					busy={rethink.asking}
					disabled={busy && !rethink.asking}
					lang={draft?.language}
					onsend={send}
				>
					<RethinkNote {rethink} {busy} />
				</NoneField>
			</div>
		{/if}
	{/if}
</div>
