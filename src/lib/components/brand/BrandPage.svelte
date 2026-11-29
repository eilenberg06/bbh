<script lang="ts">
	import { at } from '#lib/at.ts';
	import { STEPS, type Draft, type OptionStep, type Step } from '#lib/brand.ts';
	import type { ExportEntry } from '#lib/exports.ts';
	import { lookOf } from '#lib/theme.ts';
	import Chrome from './Chrome.svelte';
	import ColorsSpecimen from './ColorsSpecimen.svelte';
	import Components from './Components.svelte';
	import ExportList from './ExportList.svelte';
	import ExportMenu from './ExportMenu.svelte';
	import FontsSpecimen from './FontsSpecimen.svelte';
	import ImagerySpecimen from './ImagerySpecimen.svelte';
	import { STEP_NAMES, copyOf, decided, logoPlate, stateOf, type Mode } from './kit.ts';
	import MotionSpecimen from './MotionSpecimen.svelte';
	import Pending from './Pending.svelte';
	import RoundnessSpecimen from './RoundnessSpecimen.svelte';
	import StepsNav from './StepsNav.svelte';
	import Strategy from './Strategy.svelte';
	import SurfaceSpecimen from './SurfaceSpecimen.svelte';
	import Theme from './Theme.svelte';
	import Tile from './Tile.svelte';
	import TypeScale from './TypeScale.svelte';
	import ValuesTable from './ValuesTable.svelte';
	import VoiceSpecimen from './VoiceSpecimen.svelte';

	/**
	 * The brand so far. Every decision gets a sheet in the brand's own look; what is not decided
	 * yet keeps its place as a short note, so the page fills up as the conversation goes on.
	 */
	let {
		draft,
		mode,
		logo,
		origin,
		exports = [],
		standalone = false
	}: {
		draft: Draft | null;
		mode: Mode;
		/** The chosen logo as a `data:` address. Only ever used as the source of an image. */
		logo: string | null;
		origin: string;
		/** Every export with whether it can be had (`listExports`). */
		exports?: ExportEntry[];
		standalone?: boolean;
	} = $props();

	const look = $derived(lookOf(draft));
	const chosen = $derived(draft?.chosen);
	const copy = $derived(draft ? copyOf(draft) : { headline: '', body: '', button: '' });
	const stale = (step: Step) => draft?.stale.includes(step) ?? false;
	const hasLook = $derived(Boolean(chosen?.fonts || chosen?.colors || chosen?.roundness || chosen?.surface));
	const strategyStarted = $derived(Boolean(draft && Object.keys(draft.strategy).length));
	const started = $derived(
		draft ? new Date(draft.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''
	);
	const query = $derived(mode === 'dark' ? '?mode=dark' : '');
	// The logo as a background, printed too (browsers leave backgrounds out of a printout by default).
	// The logo's plate: the light page, or the dark one for a logo drawn for a dark ground.
	const plate = $derived(logoPlate(logo, look.colors.light.background, look.colors.dark.background));
	const plateText = $derived(plate === look.colors.light.background ? look.colors.light.foreground : look.colors.dark.foreground);
	const MARK = 'bg-(image:--logo) bg-contain bg-center bg-no-repeat [print-color-adjust:exact]';
</script>

<!-- What a section says while its step is not decided. -->
{#snippet waiting(step: Step | 'logo')}
	{@const state = draft ? stateOf(draft, step) : 'later'}
	{#if state === 'open' && step !== 'logo'}
		{step === 'values' ? `${draft?.candidates.length} candidates are on the table.` : 'Three options are on the table.'}
		{#if !standalone}
			<a href={at(`/brand/options/${step}${query}`)} class="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
				See them
			</a>
		{/if}
	{:else if state === 'next'}
		Not decided yet. This is the next step in the conversation.
	{:else if step === 'logo'}
		Not drawn yet. The logo comes last, in the colours decided before it.
	{:else}
		Not decided yet. Comes after {step === 'values' ? 'the strategy' : STEP_NAMES[STEPS[STEPS.indexOf(step) - 1]].toLowerCase()}.
	{/if}
{/snippet}

<!-- A decided step that has new options waiting says so next to its name. -->
{#snippet reopened(step: OptionStep)}
	{#if draft?.options[step]?.length}
		{#if standalone}New options open{:else}<a href={at(`/brand/options/${step}${query}`)} class="underline underline-offset-4">New options open</a>{/if}
	{/if}
{/snippet}

<Chrome title="{draft?.name ?? 'Brand'} · Brand" looks={[look]} {mode} {standalone}>
	{#snippet crumbs()}
		<span class="text-muted-foreground">Brand</span>
		{#if draft}
			<span class="text-muted-foreground/60" aria-hidden="true">/</span>
			<span class="truncate font-medium">{draft.name}</span>
			<span class="hidden text-muted-foreground sm:inline">{decided(draft)} of {STEPS.length + 1} decided</span>
		{/if}
	{/snippet}
	{#snippet actions()}
		{#if draft}<ExportMenu {exports} />{/if}
	{/snippet}

	{#if !draft}
		<div class="px-2 py-16 sm:py-24">
			<h1 class="text-2xl font-semibold tracking-tight">No brand yet</h1>
			<p class="mt-2 max-w-prose text-[15px]/6 text-muted-foreground">
				Nothing has been started. In Claude, connect this server and ask it to start a brand; this page then fills up
				step by step, from the strategy to the logo.
			</p>
		</div>
	{:else}
		<div class="grid grid-cols-1 gap-3 md:grid-cols-12">
			<!-- Name and idea, with the logo once there is one. -->
			<section class="overflow-hidden rounded-[10px] border border-border md:col-span-12">
				<Theme {look} {mode} class="@container px-5 pt-5 pb-10 sm:px-7 sm:pb-14">
					<p class="eyebrow text-muted-foreground">Brand<span class="ms-3 tracking-normal normal-case">Started {started}</span></p>
					<div class="mt-10 flex flex-wrap items-center gap-x-6 gap-y-4 sm:mt-16">
						{#if logo}
							<!-- The drawing is someone else's SVG: an image never runs what is inside it. On its own plate, so it reads in both modes. -->
							<img
								src={logo}
								alt="{draft.name} logo"
								class="size-20 shrink-0 rounded-lg object-contain p-1.5 sm:size-28"
								style:background-color={plate}
							/>
						{/if}
						<h1 class="heading min-w-0 text-6xl/[0.95] break-words @2xl:text-8xl/[0.92] @5xl:text-9xl/[0.9]">{draft.name}</h1>
					</div>
					<p class="mt-6 max-w-[34ch] text-xl/8 text-pretty @2xl:text-2xl/9">{draft.idea}</p>
				</Theme>
			</section>

			<div class="py-1 md:col-span-12">
				<StepsNav {draft} {mode} {standalone} />
			</div>

			{#if strategyStarted}
				<Tile label="Strategy" {look} {mode} class="md:col-span-12">
					<Strategy strategy={draft.strategy} />
				</Tile>
			{:else}
				<Pending label="Strategy" class="md:col-span-12">Not written yet. The conversation starts here.</Pending>
			{/if}

			{#if chosen?.values}
				<Tile label="Values" {look} {mode} stale={stale('values')} class="md:col-span-12">
					<ValuesTable values={chosen.values} />
				</Tile>
			{:else}
				<Pending label="Values" class="md:col-span-12">{@render waiting('values')}</Pending>
			{/if}

			{#if chosen?.fonts}
				<Tile label="Typography" {look} {mode} stale={stale('fonts')} class="md:col-span-12 lg:col-span-7">
					{#snippet note()}{@render reopened('fonts')}{/snippet}
					<FontsSpecimen fonts={chosen.fonts} {copy} />
				</Tile>
				<Tile label="Type scale" {look} {mode} class="md:col-span-12 lg:col-span-5">
					<TypeScale {copy} />
				</Tile>
			{:else}
				<Pending label="Typography" class="md:col-span-12">{@render waiting('fonts')}</Pending>
			{/if}

			{#if chosen?.colors}
				<Tile label="Colour" {look} {mode} stale={stale('colors')} class="md:col-span-12">
					{#snippet note()}{@render reopened('colors')}{/snippet}
					<ColorsSpecimen {look} palette={chosen.colors} name={draft.name} {copy} detail />
				</Tile>
			{:else}
				<Pending label="Colour" class="md:col-span-12">{@render waiting('colors')}</Pending>
			{/if}

			{#if chosen?.roundness}
				<Tile label="Roundness" {look} {mode} stale={stale('roundness')} class="md:col-span-6 lg:col-span-4">
					{#snippet note()}{@render reopened('roundness')}{/snippet}
					<RoundnessSpecimen roundness={chosen.roundness} name={draft.name} {copy} />
				</Tile>
			{:else}
				<Pending label="Roundness" class="md:col-span-6 lg:col-span-4">{@render waiting('roundness')}</Pending>
			{/if}
			{#if chosen?.surface}
				<Tile label="Surface" {look} {mode} stale={stale('surface')} class="md:col-span-6 lg:col-span-4">
					{#snippet note()}{@render reopened('surface')}{/snippet}
					<SurfaceSpecimen surface={chosen.surface} name={draft.name} {copy} />
				</Tile>
			{:else}
				<Pending label="Surface" class="md:col-span-6 lg:col-span-4">{@render waiting('surface')}</Pending>
			{/if}
			{#if chosen?.motion}
				<Tile label="Motion" {look} {mode} stale={stale('motion')} class="md:col-span-12 lg:col-span-4">
					{#snippet note()}{@render reopened('motion')}{/snippet}
					<MotionSpecimen motion={chosen.motion} {copy} />
				</Tile>
			{:else}
				<Pending label="Motion" class="md:col-span-12 lg:col-span-4">{@render waiting('motion')}</Pending>
			{/if}

			{#if hasLook}
				<Tile label="Components" {look} {mode} class="md:col-span-12">
					{#snippet note()}shadcn/ui in the look so far{/snippet}
					<Components name={draft.name} {copy} />
				</Tile>
			{:else}
				<Pending label="Components" class="md:col-span-12">
					Buttons, cards and fields appear here in the brand's look once type or colour is decided.
				</Pending>
			{/if}

			{#if chosen?.voice}
				<Tile label="Voice" {look} {mode} stale={stale('voice')} class="md:col-span-12 lg:col-span-7">
					{#snippet note()}{@render reopened('voice')}{/snippet}
					<VoiceSpecimen voice={chosen.voice} />
				</Tile>
			{:else}
				<Pending label="Voice" class="md:col-span-12 lg:col-span-7">{@render waiting('voice')}</Pending>
			{/if}
			{#if chosen?.imagery}
				<Tile label="Imagery" {look} {mode} stale={stale('imagery')} class="md:col-span-12 lg:col-span-5">
					{#snippet note()}{@render reopened('imagery')}{/snippet}
					<ImagerySpecimen imagery={chosen.imagery} />
				</Tile>
			{:else}
				<Pending label="Imagery" class="md:col-span-12 lg:col-span-5">{@render waiting('imagery')}</Pending>
			{/if}

			{#if logo}
				<Tile label="Logo" {look} {mode} class="md:col-span-12">
					<!--
						The drawing can be large, and it is already in the page once (the image at the top). The
						repeats here take it from one variable as a background, which is as inert as an image.
					-->
					<div class="grid gap-8 @3xl:grid-cols-[3fr_2fr] @3xl:items-center" style:--logo={`url("${logo}")`}>
						<div
							class="flex flex-wrap items-center gap-5 rounded-lg p-6 sm:p-10"
							style:background-color={plate}
							style:color={plateText}
						>
							<span class={[MARK, 'size-24 shrink-0 sm:size-32']} role="img" aria-label="{draft.name} logo"></span>
							<span class="heading min-w-0 text-5xl/none break-words sm:text-7xl/none">{draft.name}</span>
						</div>
						<div>
							<p class="eyebrow text-muted-foreground">At small sizes</p>
							<div class="mt-3 flex items-end gap-5">
								{#each [64, 32, 16] as size (size)}
									<div class="text-center">
										<span
											class={[MARK, 'block rounded-sm']}
											style:width="{size}px"
											style:height="{size}px"
											style:background-color={plate}
											aria-hidden="true"
										></span>
										<span class="mt-1.5 block font-mono text-[10px] text-muted-foreground">{size}</span>
									</div>
								{/each}
							</div>
						</div>
					</div>
				</Tile>
			{:else if chosen?.logo !== undefined}
				<Pending label="Logo" class="md:col-span-12">Logo {chosen.logo} is chosen, but its drawing is no longer stored.</Pending>
			{:else}
				<Pending label="Logo" class="md:col-span-12">{@render waiting('logo')}</Pending>
			{/if}

			{#if !standalone}
				<section id="export" class="no-print scroll-mt-16 rounded-[10px] border border-border bg-card px-5 pt-4 pb-3 sm:px-7 sm:pt-5 md:col-span-12">
					<h2 class="eyebrow text-muted-foreground">Export</h2>
					<p class="mt-1 mb-4 max-w-prose text-sm text-muted-foreground">Everything on this page can be taken away. The files always show the current state.</p>
					<ExportList {origin} {exports} />
				</section>
			{/if}
		</div>
	{/if}
</Chrome>
