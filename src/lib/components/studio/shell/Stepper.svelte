<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import { VIEW_NAMES, type View } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { NO_FILTER, groupByGate } from '../review/review.ts';
	import {
		decidedButStale,
		doneWaiting,
		entryView,
		gateOfView,
		gateSummary,
		isStaleLine,
		needLine,
		quietStale,
		staleOf,
		stillNeeded,
		viewStatus,
		waitingOptions,
		type GateEntry
	} from './frame.ts';

	/**
	 * The gates as a stepper, for any number of them: one compact line each, with its number or a
	 * check and its name, so a dozen and more still fit a laptop's height. Only the current gate
	 * says in a word where it stands; another gate says only how many findings are open in it, where
	 * it has some, so the column reads as a list and not as thirteen statuses. The gate of the open view unfolds to what it is about, its views (where it has more
	 * than one) and what it still needs. Picking a gate opens its first view that is not done.
	 * Gates not reached yet can be opened too (an existing brand is not held to the order); one
	 * whose own work is already done says so and only waits for the gates before it.
	 *
	 * The open gate and the rows under the pointer take the `secondary` role, not `accent`: in a
	 * captured palette the accent is a tint of the brand's second colour (green beside a rust brand
	 * colour), which read as a state of its own here; `secondary` is always a quiet tint of the look.
	 */
	let {
		studio,
		entries,
		loose = [],
		onpick
	}: { studio: Studio; entries: GateEntry[]; loose?: View[]; onpick?: () => void } = $props();

	const active = $derived(gateOfView(entries, studio.view));
	const started = $derived(studio.state.draft !== null);
	/** Open findings by gate, as the review groups them. */
	const openIn = $derived(
		new Map(groupByGate(studio.state.gates, studio.state.findings, NO_FILTER).map((group) => [group.state.gate.id, group.open.length]))
	);

	const draft = $derived(studio.state.draft);
	const waitingSteps = $derived(new Set<string>(waitingOptions(draft).map(({ step }) => step)));
	/** Every decision marked for a second look, so they can all be kept at once. */
	const allStale = $derived(draft?.stale ?? []);

	let keeping = $state(false);
	async function keepAll(steps: string[]) {
		keeping = true;
		for (const step of steps) if (!(await studio.act('keep', { step }))) break;
		keeping = false;
	}

	function go(view: View) {
		studio.go(view);
		onpick?.();
	}

	const DOT: Record<string, string> = {
		done: 'bg-primary',
		open: 'bg-chart-1 ring-2 ring-chart-1/25',
		next: 'border-2 border-primary bg-background',
		later: 'border bg-muted'
	};
</script>

<nav aria-label="Gates">
	{#if started}
		<!-- The review looks at every gate at once, so it has a place of its own above them. -->
		{@const review = viewStatus(studio.state, 'review')}
		<button
			type="button"
			class={[
				'mb-2 flex w-full items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-start transition-colors',
				studio.view === 'review' ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-secondary/60'
			]}
			aria-current={studio.view === 'review' ? 'page' : undefined}
			onclick={() => go('review')}
		>
			<ListChecks class="size-4 shrink-0" aria-hidden="true" />
			<span class="min-w-0 flex-1 truncate text-sm font-medium">Review</span>
			<span
				class={[
					'shrink-0 text-xs',
					studio.view === 'review' ? 'text-primary-foreground/80' : review.tone === 'open' ? 'font-medium text-foreground' : 'text-muted-foreground'
				]}>{review.text}</span
			>
		</button>
	{/if}
	<ol class="grid grid-cols-[minmax(0,1fr)]">
		{#each entries as entry (entry.gate.id)}
			{@const isActive = active?.gate.id === entry.gate.id}
			{@const summary = gateSummary(entry, entries, started, draft)}
			{@const openHere = started ? (openIn.get(entry.gate.id) ?? 0) : 0}
			{@const said = entry.current && started ? summary : openHere ? `${openHere} open` : ''}
			{@const waiting = started && doneWaiting(entry)}
			{@const decided = started && decidedButStale(entry)}
			<li class="relative">
				{#if entry.index < entries.length - 1}
					<!-- The line to the next gate: filled once this one is passed. -->
					<span
						class={['absolute top-6 bottom-[-0.375rem] left-[1.28125rem] w-px transition-colors', entry.passed ? 'bg-primary' : 'bg-border']}
						aria-hidden="true"
					></span>
				{/if}
				<button
					type="button"
					class={[
						'relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start transition-colors',
						isActive ? 'bg-secondary text-secondary-foreground' : 'hover:bg-secondary/60'
					]}
					aria-current={isActive ? 'step' : undefined}
					onclick={() => go(entryView(studio.state, entry))}
				>
					<span
						class={[
							'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums transition-colors',
							entry.passed
								? 'bg-primary text-primary-foreground'
								: entry.current && started
									? 'border-2 border-primary bg-background text-foreground'
									: waiting || decided
										? 'border border-primary bg-background text-primary'
										: 'border bg-background text-muted-foreground'
						]}
					>
						{#if entry.passed || waiting || decided}
							<Check class="size-3" aria-hidden="true" />
						{:else}
							{entry.index + 1}
						{/if}
					</span>
					<!-- The gate's name keeps its room; the word beside it gives way, with the whole of where the
					     gate stands on hover and for a screen reader. -->
					<span class={['shrink-0 text-sm', entry.current && started ? 'font-medium' : '']}>{entry.gate.title}</span>
					<span
						class={[
							'min-w-0 flex-1 truncate text-end text-xs',
							entry.current && !entry.passed && started ? 'text-foreground' : 'text-muted-foreground'
						]}
						title={summary}
						>{said}{#if summary && summary !== said}<span class="sr-only">{said ? ', ' : ''}{summary}</span>{/if}</span
					>
				</button>

				{#if isActive}
					<div class="ms-10 me-1 mt-0.5 mb-2 grid gap-2">
						<p class="text-xs text-muted-foreground">{entry.gate.note}</p>
						{#if entry.views.length > 1}
							<ul class="grid gap-0.5">
								{#each entry.views as view (view)}
									{@const status = viewStatus(studio.state, view)}
									<li>
										<button
											type="button"
											class={[
												'flex w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm transition-colors',
												studio.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'
											]}
											aria-current={studio.view === view ? 'page' : undefined}
											onclick={() => go(view)}
										>
											<span
												class={['size-2 shrink-0 rounded-full transition-colors', studio.view === view ? 'bg-primary-foreground' : DOT[status.tone]]}
												aria-hidden="true"
											></span>
											<span class="min-w-0 flex-1 truncate">{VIEW_NAMES[view]}</span>
											<span class={['shrink-0 text-xs', studio.view === view ? 'text-primary-foreground/80' : 'text-muted-foreground']}
												>{status.text}</span
											>
										</button>
									</li>
								{/each}
							</ul>
						{:else if entry.views[0] && studio.view !== entry.views[0]}
							<button
								type="button"
								class="w-fit text-xs font-medium underline underline-offset-2 hover:text-foreground"
								onclick={() => go(entry.views[0])}>Open {VIEW_NAMES[entry.views[0]]}</button
							>
						{/if}
						{#each entry.views.filter((view) => waitingSteps.has(view) && view !== studio.view) as view (view)}
							<!-- Decided, and new options on the table that nobody picked: the decision stands until one is.
							     Not for the open view: its panel shows the options and says the same under them. -->
							<div class="grid gap-1 rounded-md border border-primary px-2.5 py-2 text-xs">
								<p class="font-medium">New options for {VIEW_NAMES[view]}</p>
								<p class="text-muted-foreground">The decision stands until one of them is picked.</p>
								<button type="button" class="w-fit font-medium underline underline-offset-2" onclick={() => go(view)}>See them</button>
							</div>
						{/each}
						{#if entry.missing.length && started}
							{@const needed = stillNeeded(entry)}
							{@const stale = staleOf(entry, draft)}
							{@const lines = stale.length ? needed.lines.filter((line) => !isStaleLine(line)) : needed.lines}
							{#if stale.length}
								<div
									class={[
										'grid gap-1.5 rounded-md px-2.5 py-2 text-xs',
										quietStale(draft) ? 'bg-muted/60 text-muted-foreground' : 'border border-dashed text-muted-foreground'
									]}
								>
									<p>
										{#if quietStale(draft)}
											Decided before an earlier step changed. A brand that already exists is not held to the order, so it can simply stay.
										{:else}
											Decided before an earlier step changed. Look at it beside the new decision: keep it, or open it and pick again.
										{/if}
									</p>
									<div class="flex flex-wrap gap-1.5">
										<button
											type="button"
											class="w-fit rounded-md border bg-background px-2 py-1 font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-60"
											disabled={keeping || studio.isBusy()}
											onclick={() => keepAll(stale)}>{keeping ? 'Keeping…' : 'Keep it as it is'}</button
										>
										{#if allStale.length > stale.length}
											<button
												type="button"
												class="w-fit rounded-md px-2 py-1 font-medium text-foreground underline underline-offset-2 transition-colors hover:bg-accent disabled:opacity-60"
												disabled={keeping || studio.isBusy()}
												onclick={() => keepAll(allStale)}>Keep all {allStale.length} as they are</button
											>
										{/if}
									</div>
								</div>
							{/if}
							{#if lines.length || needed.elsewhere}
								<div class="grid gap-1 rounded-md border border-dashed px-2.5 py-2">
									<p class="text-xs font-medium">Still needed</p>
									<ul class="grid list-disc gap-0.5 ps-4 text-xs text-muted-foreground">
										{#if needed.elsewhere}
											<li class="break-words">
												{needed.elsewhere === 1 ? '1 thing' : `${needed.elsewhere} things`} from the gates before it:
												<button type="button" class="underline underline-offset-2 hover:text-foreground" onclick={() => go('review')}
													>see the review</button
												>
											</li>
										{/if}
										{#each lines.slice(0, 5) as line, i (i)}
											<li class="break-words">{needLine(line)}</li>
										{/each}
										{#if lines.length > 5}
											<li class="list-none">
												<button type="button" class="-ms-4 underline underline-offset-2 hover:text-foreground" onclick={() => go('review')}
													>and {lines.length - 5} more in the review</button
												>
											</li>
										{/if}
									</ul>
								</div>
							{/if}
						{:else if waiting && entries[entry.index - 1]}
							<p class="text-xs text-muted-foreground">Its own work is done; it passes once the gates before it do.</p>
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ol>

	{#if loose.length}
		<ul class="mt-3 grid gap-0.5 border-t pt-3">
			{#each loose as view (view)}
				<li>
					<button
						type="button"
						class={[
							'flex w-full items-center rounded-md px-2.5 py-1.5 text-start text-sm transition-colors',
							studio.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'
						]}
						onclick={() => go(view)}>{VIEW_NAMES[view]}</button
					>
				</li>
			{/each}
		</ul>
	{/if}
</nav>
