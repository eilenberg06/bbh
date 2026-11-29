<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import SearchX from '@lucide/svelte/icons/search-x';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import { KIND_NAMES, type Finding, type FindingKind, type Severity } from '#lib/audit.ts';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { STEPS, type OptionStep } from '#lib/brand.ts';
	import { isComplete, readyToSignOff } from '#lib/gates.ts';
	import { VIEW_NAMES, type View } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { cn } from '#lib/utils.ts';
	import AlternativeCard from './review/AlternativeCard.svelte';
	import FindingCard from './review/FindingCard.svelte';
	import { personError, quietStale, waitingOptions } from './shell/frame.ts';
	import GateSection from './review/GateSection.svelte';
	import {
		NO_FILTER,
		SEVERITY_NAMES,
		blocks,
		groupByGate,
		narrowed,
		outcomeLines,
		outcomeOf,
		statusOf,
		summaryOf,
		tallyLine,
		viewOf,
		type Filter,
		type Snapshot
	} from './review/review.ts';

	/**
	 * The audit in the studio: what is missing, unclear or wrong with the brand, grouped by gate,
	 * each finding with its ways out as cards that apply on click, "accept as it is", and the way to
	 * the step's panel. For a brand that already exists this is where the person sees what we found
	 * and picks the way out, so every action says afterwards what it changed.
	 *
	 * Everything goes through the audit's tools (`apply_fix`, `accept_finding`, `reopen_finding`),
	 * the same ones a model calls over MCP, so the studio and Claude can never disagree about what
	 * a fix does.
	 */
	let { studio }: { studio: Studio } = $props();

	const now = $derived(studio.state);
	const draft = $derived(now.draft);
	const findings = $derived(now.findings);
	const gates = $derived(now.gates);

	let filter = $state<Filter>({ ...NO_FILTER });
	const groups = $derived(groupByGate(gates, findings, filter));
	const open = $derived(findings.filter((finding) => !finding.accepted));
	const accepted = $derived(findings.length - open.length);
	const shown = $derived(groups.reduce((sum, group) => sum + group.findings.length, 0));
	const complete = $derived(isComplete(gates));
	const ready = $derived(readyToSignOff(gates));
	const blocking = $derived(open.filter((finding) => blocks(finding, gates)).length);

	const KINDS: FindingKind[] = ['missing', 'unclear', 'wrong'];
	const SEVERITIES: Severity[] = ['blocker', 'should', 'nice'];
	const countKind = (kind: FindingKind) => open.filter((finding) => finding.kind === kind).length;
	const countSeverity = (severity: Severity) => open.filter((finding) => finding.severity === severity).length;

	// A gate the person folded or unfolded stays that way; the others follow what they hold.
	let folded = $state<Record<string, boolean>>({});
	const isOpen = (group: (typeof groups)[number]) =>
		folded[group.state.gate.id] ?? group.findings.some((finding) => !finding.accepted || filter.accepted);

	function jump(id: string) {
		folded[id] = true;
		void tick().then(() => {
			const section = document.getElementById(`gate-${id}`);
			section?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
			section?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
		});
	}

	/** What the card that is running is doing. */
	let pending = $state<{ id: string; what: string } | null>(null);

	/** What the last action did. `go`: the panel where the work goes on (options a fix put on the table). */
	type Note = { tone: 'done' | 'failed'; head: string; lines: string[]; undo?: () => void; go?: View };
	let note = $state<Note | null>(null);
	let noteElement = $state<HTMLElement>();

	const snapshot = (): Snapshot => ({ findings: studio.state.findings, gates: studio.state.gates });

	async function run(finding: Finding, what: string, tool: string, input: Record<string, unknown>, head: string) {
		if (studio.isBusy()) return;
		const before = snapshot();
		pending = { id: finding.id, what };
		note = null;
		const result = await studio.act(tool, input);
		pending = null;
		if (!result) {
			// Said once, here beside the card, not a second time in the banner at the top of the page.
			note = { tone: 'failed', head: `${head}: that did not work`, lines: [personError(studio.error ?? 'The studio did not answer.')] };
			studio.error = null;
		} else {
			// The message below says what changed; the frame's toast would say it again on top of it.
			studio.notice = null;
			const outcome = outcomeOf(finding.id, before, snapshot());
			const after = studio.state.findings.find((other) => other.id === finding.id);
			const status =
				tool === 'reopen_finding'
					? after
						? 'It counts again.'
						: 'The audit does not find it any more, so nothing is open because of it.'
					: outcome.resolved
						? 'Resolved.'
						: outcome.accepted
							? blocks(finding, before.gates)
								? 'Kept as it is; it no longer holds a gate.'
								: 'Kept as it is.'
							: `Still open: ${after?.title ?? finding.title}.`;
			// A fix that proposes puts options on the table; the pick is made in the step's own panel.
			const view = viewOf(finding.area);
			const onTable = tool === 'apply_fix' && !outcome.resolved && (STEPS as readonly string[]).includes(view)
				? (studio.state.draft?.options[view as OptionStep]?.length ?? 0)
				: 0;
			note = {
				tone: 'done',
				head,
				lines: [
					status,
					...(onTable ? [`${onTable} option${onTable === 1 ? ' is' : 's are'} on the table for ${VIEW_NAMES[view]}; pick one there.`] : []),
					...outcomeLines(outcome)
				],
				undo: tool === 'accept_finding' ? () => reopen(finding) : undefined,
				go: onTable ? view : undefined
			};
			if (onTable) {
				// The way out was to put options on the table: take the person to them. The frame
				// offers the way back to the review.
				go(view);
				return;
			}
		}
		// The card that had the focus may be gone now; the message is the next thing to read.
		await tick();
		if (!document.activeElement || document.activeElement === document.body) noteElement?.focus();
	}

	function apply(finding: Finding, label: string) {
		const alternative = finding.alternatives?.find((entry) => entry.label === label);
		void run(finding, label, 'apply_fix', { finding: finding.id, label }, `${label}. ${alternative?.title ?? ''} for “${finding.title}”`);
	}
	const accept = (finding: Finding) =>
		void run(finding, 'accept', 'accept_finding', { finding: finding.id }, `Accepted as it is: “${finding.title}”`);
	const reopen = (finding: Finding) =>
		void run(finding, 'reopen', 'reopen_finding', { finding: finding.id }, `Looking again at “${finding.title}”`);

	function closeNote(event?: KeyboardEvent) {
		if (event && event.key !== 'Escape') return;
		note = null;
	}

	const go = (view: View) => studio.go(view);

	/** Decided steps with new options nobody picked; the audit has no finding for them. */
	const waiting = $derived(waitingOptions(draft));
	let picking = $state<string | null>(null);
	async function pick(step: OptionStep, label: string) {
		if (studio.isBusy()) return;
		picking = `${step}:${label}`;
		note = null;
		const result = await studio.act('choose', { step, label });
		picking = null;
		if (result) studio.notice = null;
		note = result
			? { tone: 'done', head: `${VIEW_NAMES[step]}: option ${label} is the decision now`, lines: ['The other options were set aside.'] }
			: { tone: 'failed', head: `${VIEW_NAMES[step]}: option ${label} could not be taken`, lines: [personError(studio.error ?? 'The studio did not answer.')] };
		if (!result) studio.error = null;
	}

	/** A link to another panel: a plain click stays in the studio, one that opens a new tab gets the address. */
	const follow = (view: View) => (event: MouseEvent) => {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		note = null;
		go(view);
	};

	const chip = (active: boolean) =>
		cn(
			'inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
			active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-accent hover:text-accent-foreground'
		);
</script>

<svelte:window onkeydown={(event) => note && closeNote(event)} />

<div class="grid gap-6">
	<header class="grid gap-3">
		<p class="eyebrow text-muted-foreground">Review</p>
		{#if draft}
			<h2 class="heading text-2xl leading-tight sm:text-3xl">What we found in {draft.name}</h2>
			<p class="text-sm text-muted-foreground">
				{tallyLine(findings)}{#if accepted}, {accepted} accepted as {accepted === 1 ? 'it is' : 'they are'}{/if}.
				{#if blocking}{blocking} of them {blocking === 1 ? 'holds' : 'hold'} a gate.{/if}
				{now.completeness}% complete{#if draft.published}, signed off{/if}.
			</p>
			<div
				class="h-1.5 overflow-hidden rounded-full bg-muted"
				role="progressbar"
				aria-label="How complete the design system is"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={now.completeness}
			>
				<div class="h-full rounded-full bg-primary transition-[width]" style:width="{now.completeness}%"></div>
			</div>
			{#if gates.length}
				<nav aria-label="Gates">
					<ol class="flex flex-wrap gap-1.5">
						{#each groups as group (group.state.gate.id)}
							{@const status = statusOf(group.state, gates)}
							<li>
								<button
									type="button"
									class={cn(
										'inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2 text-xs transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring',
										status === 'current' && 'border-primary',
										status === 'later' && 'text-muted-foreground'
									)}
									onclick={() => jump(group.state.gate.id)}
								>
									{#if status === 'passed'}<CircleCheck class="size-3.5 text-primary" aria-label="passed" />{/if}
									{group.state.gate.title}
									{#if group.open.length}<span class="text-muted-foreground tabular-nums">{group.open.length}</span>{/if}
								</button>
							</li>
						{/each}
					</ol>
				</nav>
			{/if}
		{:else}
			<h2 class="heading text-2xl leading-tight">Nothing to review yet</h2>
		{/if}
	</header>

	{#if !draft}
		<div class="grid justify-items-start gap-3 rounded-lg border border-dashed border-border p-6">
			<p class="max-w-prose text-sm text-muted-foreground">
				{#if now.sources.length}
					The material is collected, but it has not been turned into the brand yet. Adopt it under Collect; the review then
					shows what is missing, unclear or wrong, with ways out.
				{:else}
					The review looks at the brand and the material it came from. Bring what the brand has (its website, guidelines,
					logo, files) under Collect, or start from an idea.
				{/if}
			</p>
			<Button href={at('/studio?view=collect')} onclick={follow('collect')}>
				Go to Collect<ArrowRight />
			</Button>
		</div>
	{:else}
		{#if findings.length}
			<div class="flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label="Filter the findings">
				<ListFilter class="hidden size-4 text-muted-foreground sm:block" aria-hidden="true" />
				{#if open.length}
					<div class="flex flex-wrap gap-1.5" role="group" aria-label="Kind">
						<button type="button" class={chip(filter.kind === 'all')} aria-pressed={filter.kind === 'all'} onclick={() => (filter.kind = 'all')}>
							All kinds
						</button>
						{#each KINDS as kind (kind)}
							<button
								type="button"
								class={chip(filter.kind === kind)}
								aria-pressed={filter.kind === kind}
								onclick={() => (filter.kind = filter.kind === kind ? 'all' : kind)}
							>
								{KIND_NAMES[kind]}<span class="tabular-nums opacity-70">{countKind(kind)}</span>
							</button>
						{/each}
					</div>
					<div class="flex flex-wrap gap-1.5" role="group" aria-label="Severity">
						<button
							type="button"
							class={chip(filter.severity === 'all')}
							aria-pressed={filter.severity === 'all'}
							onclick={() => (filter.severity = 'all')}
						>
							Any severity
						</button>
						{#each SEVERITIES as severity (severity)}
							<button
								type="button"
								class={chip(filter.severity === severity)}
								aria-pressed={filter.severity === severity}
								onclick={() => (filter.severity = filter.severity === severity ? 'all' : severity)}
							>
								{SEVERITY_NAMES[severity]}<span class="tabular-nums opacity-70">{countSeverity(severity)}</span>
							</button>
						{/each}
					</div>
				{/if}
				{#if accepted}
					<button type="button" class={chip(filter.accepted)} aria-pressed={filter.accepted} onclick={() => (filter.accepted = !filter.accepted)}>
						Accepted<span class="tabular-nums opacity-70">{accepted}</span>
					</button>
				{/if}
			</div>
		{/if}

		<!-- "Everything is ready" would contradict new options waiting on a decided step, which come first. -->
		{#if !waiting.length && (!open.length || ((ready || complete) && !narrowed(filter)))}
			<div class="grid justify-items-start gap-3 rounded-lg border border-border bg-card p-6 text-card-foreground shadow-sm">
				<CircleCheck class="size-6 text-primary" aria-hidden="true" />
				{#if complete}
					<p class="heading text-lg">{open.length ? 'Nothing blocks' : 'Nothing is open'}, and the design system is signed off.</p>
					<p class="max-w-prose text-sm text-muted-foreground">The kit, the downloads and the server for building with it are out.</p>
					<Button href={at('/studio?view=finish')} onclick={follow('finish')}>See what is out<ArrowRight /></Button>
				{:else if ready}
					<p class="heading text-lg">{open.length ? 'Nothing blocks' : 'Nothing is open'}, and everything is ready.</p>
					<p class="max-w-prose text-sm text-muted-foreground">
						What is left is the sign-off: look at the whole design system once more, and confirm it in Finish. Then the kit is
						public and the build server is out of draft.
					</p>
					<Button href={at('/studio?view=finish')} onclick={follow('finish')}>Go to the sign-off<ArrowRight /></Button>
				{:else}
					<p class="heading text-lg">No finding is open.</p>
					<p class="max-w-prose text-sm text-muted-foreground">
						What the gates below still need is the work left: decisions that are not made yet.
					</p>
				{/if}
			</div>
		{:else if narrowed(filter) && !groups.some((group) => group.findings.some((finding) => !finding.accepted))}
			<div class="grid justify-items-start gap-3 rounded-lg border border-dashed border-border p-6">
				<SearchX class="size-5 text-muted-foreground" aria-hidden="true" />
				<p class="text-sm text-muted-foreground">No open finding matches these filters.</p>
				<Button variant="outline" size="sm" onclick={() => (filter = { ...NO_FILTER, accepted: filter.accepted })}>Show every finding</Button>
			</div>
		{/if}

		{#each waiting as entry (entry.step)}
			<!-- New options on a step that is decided: no gate holds them, so they are put first here. -->
			<article class="grid gap-3 rounded-lg border border-s-4 border-border border-s-primary bg-card p-4 text-card-foreground shadow-sm sm:p-5">
				<p class="eyebrow text-muted-foreground">{VIEW_NAMES[entry.step]} · New options</p>
				<h3 class="heading text-base leading-snug">
					{entry.options.length} new option{entry.options.length === 1 ? '' : 's'} for {VIEW_NAMES[entry.step]}, none picked yet
				</h3>
				<p class="text-sm text-muted-foreground">
					{VIEW_NAMES[entry.step]} is decided, and these were proposed since. Until one is picked, the kit and every export keep the
					decision from before.
				</p>
				<ul class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-2">
					{#each entry.options as option, index (index)}
						<li class="min-w-0">
							<AlternativeCard
								alternative={{ label: option.label, title: option.title, note: option.reason, action: { tool: 'choose', input: { step: entry.step, label: option.label } } }}
								pending={picking === `${entry.step}:${option.label}`}
								disabled={studio.isBusy()}
								onapply={() => pick(entry.step, option.label)}
							/>
						</li>
					{/each}
				</ul>
				<div>
					<Button href={at(`/studio?view=${entry.step}`)} variant="outline" size="sm" onclick={follow(entry.step)}
						>Compare them in {VIEW_NAMES[entry.step]}<ArrowRight /></Button
					>
				</div>
			</article>
		{/each}

		<div class="grid gap-4">
			{#each groups as group (group.state.gate.id)}
				{@const id = group.state.gate.id}
				<GateSection
					{id}
					title={group.state.gate.title}
					note={group.state.gate.note}
					status={statusOf(group.state, gates)}
					summary={summaryOf(group, gates)}
					count={group.findings.length}
					open={isOpen(group)}
					ontoggle={() => (folded[id] = !isOpen(group))}
				>
					{#if group.findings.length}
						<ul class="grid gap-3">
							{#each group.findings as finding, index (`${finding.id}:${index}`)}
								<li>
									<FindingCard
										{finding}
										blocks={blocks(finding, gates)}
										quiet={quietStale(draft) && finding.rule === 'step-open' && finding.id.startsWith('step-stale:')}
										pending={pending?.id === finding.id ? pending.what : null}
										busy={studio.isBusy()}
										onapply={(label) => apply(finding, label)}
										onaccept={() => accept(finding)}
										onreopen={() => reopen(finding)}
										ongo={go}
									/>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-sm text-muted-foreground">
							{#if group.open.length}
								{group.open.length === 1 ? 'Its finding is' : `Its ${group.open.length} findings are`} hidden by the filters.
							{:else if group.state.passed}
								Nothing is open here.
							{:else}
								No finding here. {group.besides.length ? 'What is left are decisions, made in their own panels.' : ''}
							{/if}
						</p>
					{/if}
				</GateSection>
			{/each}
		</div>
	{/if}
</div>

{#if note}
	<div class="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center p-4">
		<div
			bind:this={noteElement}
			tabindex="-1"
			role={note.tone === 'failed' ? 'alert' : 'status'}
			class={cn(
				'pointer-events-auto grid w-full max-w-lg gap-1 rounded-lg border bg-popover p-4 text-sm text-popover-foreground shadow-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
				note.tone === 'failed' ? 'border-destructive' : 'border-border'
			)}
		>
			<div class="flex items-start gap-2">
				{#if note.tone === 'failed'}
					<CircleX class="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
				{:else}
					<CircleCheck class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
				{/if}
				<p class="flex-1 font-medium break-words">{note.head}</p>
				<button
					type="button"
					class="-m-1 rounded-sm p-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
					aria-label="Close"
					onclick={() => closeNote()}
				>
					<X class="size-4" />
				</button>
			</div>
			<div class="grid max-h-48 gap-1 overflow-y-auto ps-6 text-muted-foreground">
				{#each note.lines as line, index (index)}<p class="break-words whitespace-pre-line">{line}</p>{/each}
			</div>
			{#if note.undo || note.go}
				<div class="flex flex-wrap gap-2 ps-6 pt-1">
					{#if note.go}
						{@const view = note.go}
						<Button size="sm" href={at(`/studio?view=${view}`)} onclick={follow(view)}>Open {VIEW_NAMES[view]}<ArrowRight /></Button>
					{/if}
					{#if note.undo}
						<Button variant="outline" size="sm" disabled={studio.isBusy()} onclick={note.undo}>Undo</Button>
					{/if}
				</div>
			{/if}
		</div>
	</div>
{/if}
