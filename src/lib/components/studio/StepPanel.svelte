<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Lock from '@lucide/svelte/icons/lock';
	import { page } from '$app/state';
	import type { Option, OptionStep } from '#lib/brand.ts';
	import type { Mode } from '#lib/components/brand/kit.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { KIND_NAMES } from '#lib/audit.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import { at } from '#lib/at.ts';
	import { fontFaceCss, fontsHref, lookOf } from '#lib/theme.ts';
	import FontStatus from '#lib/components/brand/FontStatus.svelte';
	import DecisionCard from './steps/DecisionCard.svelte';
	import Glance from './steps/Glance.svelte';
	import { STEP_PROMPTS, badgeShown, blockedBy, modeOf, provenance, tableLine } from './steps/describe.ts';
	import OptionCard from './steps/OptionCard.svelte';
	import SuggestCard from './steps/SuggestCard.svelte';
	import Pictures from './pictures/Pictures.svelte';

	/**
	 * The panel for one of the seven option steps. What is on the table is shown large, each option
	 * in its own look on top of what is decided so far, with where it came from (read from the
	 * brand's material, or our proposal) and a button that picks it. A decided step shows the
	 * decision, why, and where from, with "change" (and "keep" when it is marked for a second
	 * look). With nothing on the table, "Suggest three" puts options there through the same
	 * `propose_*` tools a model uses.
	 */
	let { studio, step }: { studio: Studio; step: OptionStep } = $props();

	let root = $state<HTMLElement>();
	let changing = $state(false);
	// The panel is drawn in the studio's mode; the previews inside need it said explicitly.
	const mode: Mode = $derived(modeOf(page.url, root));

	const draft = $derived(studio.state.draft);
	const options = $derived((draft?.options[step] ?? []) as Option[]);
	const decided = $derived(draft?.chosen[step] !== undefined);
	const blocked = $derived(draft ? blockedBy(draft, step) : undefined);
	const base = $derived(lookOf(draft));
	const looks = $derived(options.map((option) => lookOf(draft, step, option)));
	const findings = $derived(
		studio.state.findings.filter((finding) => finding.area === step && !finding.accepted && !draft?.accepted?.includes(finding.id))
	);
	const status = $derived(
		!draft
			? '' // The panel says so in a sentence, with the way to start.
			: options.length
				? decided
					? 'Decided, with new options on the table'
					: 'Options on the table'
				: decided
					? draft.stale.includes(step)
						? 'Decided, worth a second look'
						: 'Decided'
					: blocked
						? `Waiting for ${VIEW_NAMES[blocked].toLowerCase()}`
						: 'Not started'
	);
	// As in `Chrome`: the faces of every look shown, Google's where it has them, the brand's own files by checked rules.
	const href = $derived(fontsHref([base, ...looks]));
	const faces = $derived(fontFaceCss([base, ...looks], at));
	// A badge only where it tells the options apart (or says it was read, or written by the person).
	const origins = $derived(options.map((option) => provenance(option.origin, studio.state.sources)));
	const badges = $derived(origins.map((own) => badgeShown(own, origins)));
	// Generated or uploaded pictures live under the imagery; the line under the name says so.
	const pictures = $derived(step === 'imagery' ? studio.state.sources.filter((source) => source.kind === 'image').length : 0);
	const prompt = $derived(
		pictures ? `${STEP_PROMPTS.imagery} The brand’s ${pictures === 1 ? 'picture is' : `${pictures} pictures are`} here too, below the style.` : STEP_PROMPTS[step]
	);
	const anchor = (label: string) => `option-${step}-${label}`;
	const COLUMNS = { 1: '', 2: '@3xl/steps:grid-cols-2', 3: '@4xl/steps:grid-cols-3' } as Record<number, string>;

	// A new step, or options arriving, closes the suggestions that were opened for a change.
	$effect(() => {
		void step;
		void options.length;
		changing = false;
	});
</script>

<svelte:head>
	{#if href}<link rel="stylesheet" {href} />{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

<div bind:this={root} class="@container/steps grid min-w-0 grid-cols-1 gap-6">
	<header class="grid gap-1">
		{#if status}<p class="eyebrow text-muted-foreground">{status}</p>{/if}
		<h2 class="heading text-2xl sm:text-3xl">{VIEW_NAMES[step]}</h2>
		<p class="max-w-2xl text-sm text-muted-foreground">{prompt}</p>
	</header>

	<!-- Before a brand is started too: the faces read from the material are worn already, and one may be missing. -->
	{#if step === 'fonts'}<FontStatus state={studio.state} upload={() => studio.go('collect')} />{/if}
	{#if !draft}
		<section class="grid justify-items-start gap-3 rounded-xl border-(length:--border-width) border-dashed border-border p-6">
			<p class="max-w-prose text-sm text-muted-foreground">
				No brand is started yet. Bring what the brand already has, or start from an idea; the options for {VIEW_NAMES[step].toLowerCase()} come after that.
			</p>
			<Button variant="outline" onclick={() => studio.go('collect')}>Start with the material<ArrowRight aria-hidden="true" /></Button>
		</section>
	{:else}
		{#if decided}
			<DecisionCard
				{studio}
				{draft}
				{step}
				look={base}
				{mode}
				compact={options.length > 0}
				{changing}
				onchange={options.length ? undefined : () => (changing = true)}
			/>
		{/if}

		{#if options.length}
			<section class="grid gap-3" aria-label="Options for {VIEW_NAMES[step].toLowerCase()}">
				<div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
					<p class="max-w-[68ch] text-sm text-pretty">{tableLine(options)}</p>
					{#if !changing}
						<Button variant="link" class="h-auto px-0" onclick={() => (changing = true)}>Ask for other options</Button>
					{/if}
				</div>
				{#if changing}
					<SuggestCard {studio} {draft} {step} oncancel={() => (changing = false)} />
				{/if}
				{#if options.length > 1}
					<!-- Side by side the cards are their own comparison; stacked, the strip is. -->
					<div class={options.length === 3 ? '@4xl/steps:hidden' : '@3xl/steps:hidden'}>
						<Glance {draft} {step} {options} {looks} {mode} {anchor} />
					</div>
				{/if}
				<div class={['grid grid-cols-1 gap-4', COLUMNS[Math.min(options.length, 3)]]}>
					{#each options as option, i (option.label)}
						<OptionCard {studio} {draft} {step} {option} look={looks[i]} {mode} id={anchor(option.label)} badge={badges[i]} />
					{/each}
				</div>
				{#if decided}
					<p class="text-xs text-muted-foreground">The decision above stays until you pick one of these.</p>
				{/if}
			</section>
		{:else if blocked && !decided}
			<section class="flex flex-wrap items-start gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground">
				<span class="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground" aria-hidden="true"><Lock class="size-5" /></span>
				<div class="grid min-w-0 flex-1 gap-1">
					<h3 class="heading text-lg">{VIEW_NAMES[blocked]} first</h3>
					<p class="max-w-[68ch] text-sm text-pretty text-muted-foreground">
						A brand from a fresh idea is built in order, each step on the ones before it.
						{VIEW_NAMES[step]} comes after {VIEW_NAMES[blocked].toLowerCase()}, which is not decided yet.
					</p>
				</div>
				<Button variant="outline" onclick={() => studio.go(blocked)}>Go to {VIEW_NAMES[blocked].toLowerCase()}<ArrowRight aria-hidden="true" /></Button>
			</section>
		{:else if !decided || changing}
			<SuggestCard {studio} {draft} {step} oncancel={decided ? () => (changing = false) : undefined} />
		{/if}

		{#if step === 'imagery' && decided}
			<Pictures {studio} {draft} />
		{/if}

		{#if findings.length}
			<section class="grid gap-2 rounded-xl border-(length:--border-width) border-border p-5" aria-labelledby="step-findings">
				<h3 id="step-findings" class="eyebrow text-muted-foreground">Open in the review</h3>
				<ul class="grid gap-1.5">
					{#each findings as finding (finding.id)}
						<li class="flex gap-2 text-sm">
							<span class="shrink-0 font-medium">{KIND_NAMES[finding.kind]}:</span>
							<span class="min-w-0">{finding.title}</span>
						</li>
					{/each}
				</ul>
				<div><Button variant="outline" size="sm" onclick={() => studio.go('review')}>Go to the review<ArrowRight aria-hidden="true" /></Button></div>
			</section>
		{/if}
	{/if}
</div>
