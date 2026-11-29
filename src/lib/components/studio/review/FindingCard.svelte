<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import type { Finding } from '#lib/audit.ts';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VIEW_NAMES, type View } from '#lib/studio.ts';
	import { cn } from '#lib/utils.ts';
	import AlternativeCard from './AlternativeCard.svelte';
	import { needLine, todoOf } from '../shell/frame.ts';
	import { canAccept, foldDetail, viewOf } from './review.ts';

	/**
	 * One finding, kept calm: a coloured edge and one word when it holds a gate, its title, what was
	 * seen (long quotes from the material folded behind "Show what was read", with where it was
	 * seen), what to do, then its ways out as cards that apply on click, or the button to the panel
	 * where it is fixed, and "Accept as it is" as a quiet text button (not where the server would refuse it: `canAccept`). Only the first open finding
	 * of a gate gets the strong button (`primary`), so a gate of three does not shout three times.
	 * The card only reports what the person picked; the panel runs the tools.
	 */
	let {
		finding,
		blocks,
		quiet = false,
		primary = true,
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
		/** Its way to the panel is the strong button: the first open finding of its gate. */
		primary?: boolean;
		/** What of this card is running: an alternative's label, `accept` or `reopen`. */
		pending: string | null;
		/** Some tool is running somewhere in the studio. */
		busy: boolean;
		onapply: (label: string) => void;
		onaccept: () => void;
		onreopen: () => void;
		ongo: (view: View) => void;
	} = $props();

	const view = $derived(viewOf(finding.area));
	const alternatives = $derived(finding.alternatives ?? []);
	const runnable = $derived(alternatives.some((alternative) => alternative.action));
	const titleId = $derived(`finding-${finding.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`);
	const evidence = $derived(finding.evidence ?? []);
	/** In the person's words: never the instructions for a model, which name tools. */
	const todo = $derived(todoOf(finding));
	const detail = $derived(foldDetail(finding.detail ?? ''));
	/** Whether the folded part (the rest of a long detail, where it was seen) is open. */
	let expanded = $state(false);
	const foldable = $derived(Boolean(detail.rest) || evidence.length > 0);
	const foldId = $derived(`${titleId}-more`);
	/** Holds a gate, and nothing softens it: the one marker of how serious it is. */
	const marked = $derived(blocks && !finding.accepted && !quiet);

	function go(event: MouseEvent) {
		// A plain click stays in the studio; a click that opens a new tab gets the address.
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		ongo(view);
	}
</script>

<article
	class={cn(
		'rounded-lg border border-border bg-card text-card-foreground transition-colors',
		finding.accepted || quiet ? 'bg-muted/40' : 'shadow-sm',
		marked && 'border-s-4 border-s-destructive'
	)}
	aria-labelledby={titleId}
>
	<div class="grid gap-3 p-4 sm:p-5">
		<div class="grid gap-1.5">
			{#if marked || finding.accepted}
				<p class={cn('flex items-center gap-1 text-xs font-medium', marked ? 'text-destructive' : 'text-muted-foreground')}>
					{#if finding.accepted}<Check class="size-3.5" aria-hidden="true" />Accepted as it is{:else}Blocking{/if}
				</p>
			{/if}
			<h3 id={titleId} class="heading text-base leading-snug">{needLine(finding.title)}</h3>
			{#if quiet}
				<p class="text-sm leading-relaxed text-muted-foreground">
					A brand that already exists is not held to the order of the steps, so this decision can simply stay. Keep it, or open the step if
					it no longer fits.
				</p>
			{:else if detail.start}
				<p class="text-sm leading-relaxed break-words text-muted-foreground">{expanded && detail.rest ? detail.rest : detail.start}</p>
			{/if}
			{#if foldable && !quiet}
				<div id={foldId} hidden={!expanded || !evidence.length}>
					<p class="text-xs font-medium text-muted-foreground">Where it was seen</p>
					<ul class="mt-1 grid gap-1 border-s-2 border-border ps-3 text-xs text-muted-foreground">
						{#each evidence as line, index (index)}<li class="break-words">{line}</li>{/each}
					</ul>
				</div>
				<button
					type="button"
					class="inline-flex w-fit items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
					aria-expanded={expanded}
					aria-controls={foldId}
					onclick={() => (expanded = !expanded)}
				>
					{expanded ? 'Show less' : 'Show what was read'}<ChevronDown class={cn('size-3.5 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
				</button>
			{/if}
		</div>

		{#if !finding.accepted}
			{#if !quiet && todo}<p class="text-sm leading-relaxed break-words">{todo}</p>{/if}

			{#if alternatives.length}
				<!-- By the room the card has, not the window: beside the conversation the panel is narrow on a wide screen. -->
				<ul class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-2" aria-label={runnable ? 'Ways out' : 'Ways out, as advice'}>
					{#each alternatives as alternative, index (index)}
						<li class="min-w-0">
							<AlternativeCard {alternative} pending={pending === alternative.label} disabled={busy} onapply={() => onapply(alternative.label)} />
						</li>
					{/each}
				</ul>
			{/if}
		{/if}

		<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
			{#if finding.accepted}
				<Button variant="outline" size="sm" disabled={busy} onclick={onreopen}>
					{#if pending === 'reopen'}<LoaderCircle class="animate-spin" />{:else}<Undo2 />{/if}Look at it again<span class="sr-only">: {needLine(finding.title)}</span>
				</Button>
			{:else}
				<Button href={at(`/studio?view=${view}`)} variant={primary && !runnable ? 'default' : 'outline'} size="sm" onclick={go}>
					Open {VIEW_NAMES[view]}<ArrowRight />
				</Button>
				{#if canAccept(finding)}
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
						disabled={busy}
						onclick={onaccept}
					>
						{#if pending === 'accept'}<LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />{/if}Accept as it is<span class="sr-only">: {needLine(finding.title)}</span>
					</button>
				{/if}
			{/if}
		</div>
	</div>
</article>
