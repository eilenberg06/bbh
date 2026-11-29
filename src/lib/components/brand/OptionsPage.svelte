<script lang="ts">
	import { at } from '#lib/at.ts';
	import { STEPS, type Draft, type Option, type Step } from '#lib/brand.ts';
	import { lookOf } from '#lib/theme.ts';
	import Chrome from './Chrome.svelte';
	import { STEP_NAMES, describe, isOptionStep, type Mode } from './kit.ts';
	import Specimen from './Specimen.svelte';
	import StepsNav from './StepsNav.svelte';
	import Theme from './Theme.svelte';
	import Tile from './Tile.svelte';
	import ValuesTable from './ValuesTable.svelte';

	/**
	 * What is on the table for one step: the value candidates as a table, or three options side by
	 * side, each in its own look on top of everything decided so far.
	 */
	let {
		draft,
		step,
		mode,
		standalone = false
	}: { draft: Draft | null; step: Step; mode: Mode; standalone?: boolean } = $props();

	const options = $derived((draft && isOptionStep(step) ? (draft.options[step] ?? []) : []) as Option[]);
	const candidates = $derived(step === 'values' ? (draft?.candidates ?? []) : []);
	const base = $derived(lookOf(draft));
	const looks = $derived(options.map((option) => (isOptionStep(step) ? lookOf(draft, step, option) : base)));
	const decision = $derived(draft ? describe(draft, step) : undefined);
	const open = $derived(options.length > 0 || candidates.length > 0);
	const name = $derived(STEP_NAMES[step]);
</script>

<Chrome title="{name} · {draft?.name ?? 'Brand'}" looks={[base, ...looks]} {mode} {standalone}>
	{#snippet crumbs()}
		{#if standalone}
			<span class="text-muted-foreground">Brand</span>
		{:else}
			<a href={at(`/brand${mode === 'dark' ? '?mode=dark' : ''}`)} class="text-muted-foreground transition-colors hover:text-foreground">Brand</a>
		{/if}
		{#if draft}
			<span class="text-muted-foreground/60" aria-hidden="true">/</span>
			<span class="truncate font-medium">{draft.name}</span>
		{/if}
		<span class="text-muted-foreground/60" aria-hidden="true">/</span>
		<span class="truncate">{name}</span>
	{/snippet}

	{#if !draft}
		<div class="px-2 py-16 sm:py-24">
			<h1 class="text-2xl font-semibold tracking-tight">No brand yet</h1>
			<p class="mt-2 max-w-prose text-[15px]/6 text-muted-foreground">
				Nothing has been started. In Claude, connect this server and ask it to start a brand; the options for each step
				will appear here.
			</p>
		</div>
	{:else}
		<StepsNav {draft} current={step} {mode} {standalone} />

		<header class="px-2 pt-8 pb-6 sm:pt-10">
			<p class="eyebrow text-muted-foreground">Step {STEPS.indexOf(step) + 1} of {STEPS.length}</p>
			<h1 class="mt-1.5 text-3xl font-semibold tracking-tight">{name}</h1>
			<p class="mt-2 max-w-[62ch] text-[15px]/6 text-pretty text-muted-foreground">
				{#if candidates.length}
					{candidates.length} candidates for the brand's values. Five or six of them will stay: tell Claude which, and what
					to reword.
				{:else if options.length}
					Three options, each shown on top of everything decided so far. Tell Claude which one you want, or what to change.
				{:else if decision}
					This step is decided. Ask Claude to open it again if you want to see other options.
				{:else}
					Nothing is proposed for this step yet.
				{/if}
			</p>
			{#if decision}
				<p class="mt-3 max-w-[62ch] text-[15px]/6 text-pretty">
					<span class="font-medium">{open ? 'Decided so far:' : 'Decided:'}</span>
					{decision}
				</p>
			{/if}
		</header>

		{#if candidates.length}
			<Tile label="Value candidates" look={base} {mode}>
				<ValuesTable values={candidates} />
			</Tile>
		{:else if options.length && isOptionStep(step)}
			<!-- Side by side, each option is two rows of one shared grid, so the specimens start level whatever the length of the reasons. -->
			<div class="grid gap-3 lg:grid-cols-3">
				{#each options as option, i (option.label)}
					<article class="overflow-hidden rounded-[10px] border border-border lg:row-span-2 lg:grid lg:grid-rows-subgrid lg:gap-y-0">
						<Theme look={looks[i]} {mode} class="h-full lg:row-span-2 lg:grid lg:grid-rows-subgrid lg:gap-y-0">
							<header class="px-5 pt-5 pb-5 sm:px-6">
								<p class="flex items-center gap-2.5">
									<span class="eyebrow inline-flex size-6 items-center justify-center rounded-full bg-foreground text-xs tracking-normal text-background">
										{option.label}
									</span>
									<span class="eyebrow text-muted-foreground">Option {option.label}</span>
								</p>
								<h2 class="heading mt-4 text-2xl/[1.15]">{option.title}</h2>
								<p class="mt-2 text-[15px]/6 text-pretty text-muted-foreground">{option.reason}</p>
							</header>
							<!-- The container is the body, not the option: a container cannot pass the shared rows on. -->
							<div class="@container border-t border-border px-5 pt-5 pb-6 sm:px-6">
								<Specimen {draft} {step} value={option.value} look={looks[i]} />
							</div>
						</Theme>
					</article>
				{/each}
			</div>
		{:else if decision}
			{#if step === 'values'}
				<Tile label="Values" look={base} {mode} stale={draft.stale.includes(step)}>
					<ValuesTable values={draft.chosen.values ?? []} />
				</Tile>
			{:else if isOptionStep(step)}
				<Tile label={name} look={base} {mode} stale={draft.stale.includes(step)}>
					<Specimen {draft} {step} value={draft.chosen[step]!} look={base} detail />
				</Tile>
			{/if}
		{:else}
			<div class="rounded-[10px] border border-dashed border-border px-5 py-10 text-center text-sm text-muted-foreground sm:px-7">
				Nothing proposed yet. The options will appear here as soon as Claude suggests them.
			</div>
		{/if}
	{/if}
</Chrome>
