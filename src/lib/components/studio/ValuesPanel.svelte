<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import ValuesTable from '#lib/components/brand/ValuesTable.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import ReadingCard from './foundation/ReadingCard.svelte';
	import ValuesEditor from './foundation/ValuesEditor.svelte';
	import { strategyProgress, valueFindings, valuesBlocked } from './foundation/foundation.ts';
	import { keyOf, open } from './foundation/held.svelte.ts';
	import { writeValues } from './foundation/suggest.ts';

	/**
	 * The studio's Values panel. Candidates on the table (proposed, or read from the material) are
	 * a table to pick five or six from, edit and add to; approving records them with `set_values`.
	 * With nothing on the table and a model on the server, "Write candidates" has them written.
	 * Decided values are shown as the brand's table, with where they came from and "change".
	 */
	let { studio }: { studio: Studio } = $props();

	const draft = $derived(studio.state.draft);
	const decided = $derived(draft?.chosen.values);
	const origin = $derived(draft?.origins?.values?.from === 'captured' ? draft.origins.values : undefined);
	const remarks = $derived(valueFindings(studio.state.findings));
	const blocked = $derived(draft ? valuesBlocked(draft) : undefined);
	// Changing stays open across a visit to another panel, until it is approved or cancelled.
	const changingKey = $derived(keyOf(draft?.createdAt, 'values:changing'));
	const editingDecided = $derived(!!decided && !!open[changingKey]);
	const setChanging = (on: boolean) => {
		if (on) open[changingKey] = true;
		else delete open[changingKey];
	};
	let approvedNow = $state(false);

	let writing = $state(false);
	let writeProblem = $state<string | null>(null);
	async function writeCandidates() {
		if (writing) return;
		writing = true;
		writeProblem = null;
		try {
			await writeValues(studio);
		} catch (e) {
			writeProblem = e instanceof Error ? e.message : String(e);
		} finally {
			writing = false;
		}
	}
	const fresh = $derived(!!draft && strategyProgress(draft.strategy).open.length > 0 && draft.path !== 'existing');
</script>

<div class="grid min-w-0 grid-cols-1 gap-6">
	<header class="grid gap-1">
		<h2 class="heading text-2xl sm:text-3xl">What the brand stands for</h2>
		<p class="max-w-2xl text-sm text-muted-foreground">
			Five or six values, each with what it means here and three to five keywords. Typeface, colour, shape and voice are
			all chosen from these keywords, so a value that could belong to any company gives them nothing to go on.
		</p>
	</header>

	{#if !draft}
		<section class="grid justify-items-start gap-3 rounded-xl border-(length:--border-width) border-dashed border-border p-6">
			<h3 class="heading text-lg">No brand yet</h3>
			<p class="max-w-xl text-sm text-muted-foreground">
				Values belong to a brand. Bring what the brand already has and adopt it, or start from an idea.
			</p>
			<Button variant="outline" onclick={() => studio.go('collect')}>Go to Collect<ArrowRight /></Button>
		</section>
	{:else}
		{#if origin}
			<ReadingCard {studio} {origin} area="values" lines={[]} note={origin.note} />
		{/if}

		{#if remarks.other.length}
			<ul class="grid gap-2">
				{#each remarks.other as finding (finding.id)}
					<li class="flex gap-2 rounded-lg border-(length:--border-width) border-border bg-card p-4 text-sm text-card-foreground">
						<CircleAlert class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span><span class="font-medium">{finding.title}.</span> <span class="text-muted-foreground">{finding.detail}</span></span>
					</li>
				{/each}
			</ul>
		{/if}

		{#if decided && !editingDecided}
			<section class="grid gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground" aria-labelledby="values-decided">
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="grid gap-0.5">
						<h3 id="values-decided" class="heading text-lg">The brand's {decided.length} values</h3>
						<!-- Read from the material: the card above says so, and from where. -->
						<p class="text-sm text-muted-foreground empty:hidden" role="status">
							{#if approvedNow}Approved. The later steps are chosen from these keywords.{:else if !origin}Approved.{/if}
						</p>
					</div>
					<Button variant="outline" onclick={() => (setChanging(true), (approvedNow = false))}><Pencil />Change</Button>
				</div>
				<div class="@container">
					<ValuesTable values={decided} />
				</div>
				{#each decided as value (value.value)}
					{@const remark = remarks.byValue.get(value.value.toLowerCase())}
					{#if remark}
						<p class="flex gap-2 text-sm">
							<CircleAlert class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span><span class="font-medium">{remark.title}.</span> <span class="text-muted-foreground">{remark.detail}</span></span>
						</p>
					{/if}
				{/each}
			</section>
			{#if draft.stale.length === 0 && !draft.chosen.fonts}
				<div class="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-4 text-sm">
					<p class="min-w-0 flex-1">The values are set. Next comes the typography, chosen from their keywords.</p>
					<Button onclick={() => studio.go('fonts')}>On to typography<ArrowRight /></Button>
				</div>
			{/if}
		{:else}
			{#if decided}
				<p class="text-sm text-muted-foreground">
					Changing the values: untick what goes, edit what is off, add what is missing. Nothing changes until you approve.
				</p>
			{:else if draft.candidates.length}
				<p class="text-sm text-muted-foreground">
					{draft.candidates.length} candidates are on the table{draft.path === 'existing' ? ', read from the material' : ''}. Tick the five or six
					that are truly this brand, reword them as you like, or add your own.
				</p>
			{:else}
				<section class="grid gap-2 rounded-xl border-(length:--border-width) border-dashed border-border p-5">
					<h3 class="heading text-lg">No candidates yet</h3>
					<p class="max-w-2xl text-sm text-muted-foreground">
						{#if studio.state.agent}
							Have eight to ten candidates written from the strategy and pick from them, or write the values yourself
							below.
						{:else}
							Write the values yourself below: a name, what it means for this brand in a sentence, and three to five
							keywords that a typeface or a colour could be. An agent connected over MCP can also propose candidates.
						{/if}
					</p>
					{#if studio.state.agent}
						<div class="flex flex-wrap items-center gap-3">
							<Button variant="outline" disabled={writing} onclick={writeCandidates}>
								{#if writing}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Writing candidates…{:else}<Sparkles />Write candidates{/if}
							</Button>
						</div>
						{#if writeProblem}
							<p class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{writeProblem}</p>
						{/if}
					{/if}
				</section>
			{/if}

			{#if blocked && fresh}
				<div class="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-4 text-sm">
					<p class="min-w-0 flex-1">{blocked} You can prepare the table now and approve it once the strategy is complete.</p>
					<Button variant="outline" onclick={() => studio.go('strategy')}>Open the strategy<ArrowRight /></Button>
				</div>
			{/if}

			<ValuesEditor
				{studio}
				changing={!!decided}
				byValue={remarks.byValue}
				onclose={(approved) => {
					approvedNow = approved;
					setChanging(false);
				}}
			/>
		{/if}
	{/if}
</div>
