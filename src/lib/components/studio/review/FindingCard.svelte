<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import CircleQuestionMark from '@lucide/svelte/icons/circle-question-mark';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { KIND_NAMES, type Finding, type FindingKind } from '#lib/audit.ts';
	import { at } from '#lib/at.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VIEW_NAMES, type View } from '#lib/studio.ts';
	import { cn } from '#lib/utils.ts';
	import AlternativeCard from './AlternativeCard.svelte';
	import { needLine, todoOf } from '../shell/frame.ts';
	import { SEVERITY_NAMES, areaName, viewOf } from './review.ts';

	/**
	 * One finding: how serious it is and of what kind, what was seen and where, what to do, its
	 * ways out as cards that apply on click, "accept as it is", and the way to the step's panel.
	 * The card only reports what the person picked; the panel runs the tools.
	 */
	let {
		finding,
		blocks,
		quiet = false,
		pending,
		busy,
		onapply,
		onaccept,
		onreopen,
		ongo
	}: {
		finding: Finding;
		/** It keeps a gate from passing. */
		blocks: boolean;
		/** Said as a remark, not as work: a second look on a brand that exists, which is not held to the order. */
		quiet?: boolean;
		/** What of this card is running: an alternative's label, `accept` or `reopen`. */
		pending: string | null;
		/** Some tool is running somewhere in the studio. */
		busy: boolean;
		onapply: (label: string) => void;
		onaccept: () => void;
		onreopen: () => void;
		ongo: (view: View) => void;
	} = $props();

	const KIND_ICONS: Record<FindingKind, typeof CircleX> = { missing: CircleDashed, unclear: CircleQuestionMark, wrong: CircleX };
	const Icon = $derived(KIND_ICONS[finding.kind]);
	const view = $derived(viewOf(finding.area));
	const alternatives = $derived(finding.alternatives ?? []);
	const runnable = $derived(alternatives.some((alternative) => alternative.action));
	const titleId = $derived(`finding-${finding.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`);
	const evidence = $derived(finding.evidence ?? []);
	/** In the person's words: never the instructions for a model, which name tools. */
	const todo = $derived(todoOf(finding));

	function go(event: MouseEvent) {
		// A plain click stays in the studio; a click that opens a new tab gets the address.
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		ongo(view);
	}
</script>

<article
	class={cn(
		'rounded-lg border border-border bg-card text-card-foreground shadow-sm transition-colors',
		finding.accepted || quiet ? 'bg-muted/40 shadow-none' : finding.severity === 'blocker' && 'border-s-4 border-s-destructive'
	)}
	aria-labelledby={titleId}
>
	<div class="grid gap-3 p-4 sm:p-5">
		<div class="flex flex-wrap items-center gap-1.5">
			<Badge
				variant={finding.accepted || quiet ? 'outline' : finding.severity === 'blocker' ? 'destructive' : finding.severity === 'should' ? 'secondary' : 'outline'}
			>
				{quiet ? SEVERITY_NAMES.nice : SEVERITY_NAMES[finding.severity]}
			</Badge>
			<Badge variant="outline"><Icon aria-hidden="true" />{KIND_NAMES[finding.kind]}</Badge>
			<span class="eyebrow text-muted-foreground">{areaName(finding.area)}</span>
			{#if finding.accepted}
				<Badge variant="outline" class="ms-auto"><Check aria-hidden="true" />Accepted as it is</Badge>
			{:else if !blocks}
				<span class="ms-auto text-xs text-muted-foreground">Does not block</span>
			{/if}
		</div>

		<div class="grid gap-1.5">
			<h4 id={titleId} class="heading text-base leading-snug">{needLine(finding.title)}</h4>
			{#if quiet}
				<p class="text-sm leading-relaxed text-muted-foreground">
					A brand that already exists is not held to the order of the steps, so this decision can simply stay. Keep it, or open the step if
					it no longer fits.
				</p>
			{:else if finding.detail}<p class="text-sm leading-relaxed break-words text-muted-foreground">{finding.detail}</p>{/if}
		</div>

		{#if evidence.length}
			<details class="group text-sm">
				<summary
					class="w-fit cursor-pointer rounded-sm text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
				>
					Where it was seen ({evidence.length})
				</summary>
				<ul class="mt-2 grid gap-1 border-s-2 border-border ps-3 text-xs text-muted-foreground">
					{#each evidence as line, index (index)}<li class="break-words">{line}</li>{/each}
				</ul>
			</details>
		{/if}

		{#if !finding.accepted}
			{#if !quiet && todo}<p class="text-sm leading-relaxed break-words"><span class="font-medium">What to do:</span> {todo}</p>{/if}

			{#if alternatives.length}
				<div class="grid gap-2">
					<p class="eyebrow text-muted-foreground">{runnable ? 'Pick a way out' : 'Ways out'}</p>
					<!-- By the room the card has, not the window: beside the conversation the panel is narrow on a wide screen. -->
					<ul class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-2">
						{#each alternatives as alternative, index (index)}
							<li class="min-w-0">
								<AlternativeCard
									{alternative}
									pending={pending === alternative.label}
									disabled={busy}
									onapply={() => onapply(alternative.label)}
								/>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		{/if}

		<div class="flex flex-wrap items-center gap-2 pt-1">
			{#if finding.accepted}
				<Button variant="outline" size="sm" disabled={busy} onclick={onreopen}>
					{#if pending === 'reopen'}<LoaderCircle class="animate-spin" />{:else}<Undo2 />{/if}Look at it again<span class="sr-only">: {needLine(finding.title)}</span>
				</Button>
			{:else}
				<Button
					href={at(`/studio?view=${view}`)}
					variant={runnable ? 'outline' : 'default'}
					size="sm"
					onclick={go}
				>
					Open {VIEW_NAMES[view]}<ArrowRight />
				</Button>
				<Button variant="ghost" size="sm" disabled={busy} onclick={onaccept}>
					{#if pending === 'accept'}<LoaderCircle class="animate-spin" />{:else}<Check />{/if}Accept as it is<span class="sr-only">: {needLine(finding.title)}</span>
				</Button>
			{/if}
		</div>
	</div>
</article>
