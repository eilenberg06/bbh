<script lang="ts">
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import BrandColours from '#lib/components/kit/colors/BrandColours.svelte';
	import ChartColours from '#lib/components/kit/colors/ChartColours.svelte';
	import ContrastTable from '#lib/components/kit/colors/ContrastTable.svelte';
	import PaletteOrigin from '#lib/components/kit/colors/PaletteOrigin.svelte';
	import Proportions from '#lib/components/kit/colors/Proportions.svelte';
	import RoleTable from '#lib/components/kit/colors/RoleTable.svelte';
	import UseColours from '#lib/components/kit/colors/UseColours.svelte';
	import type { Mode } from '#lib/components/kit/colors/sheet.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { at } from '#lib/at.ts';
	import { pageHref } from '#lib/components/kit/shell/nav.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { lookOf } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Colours page: the brand colours large with every value to copy, every role in light
	 * and dark, the text pairs with their contrast, the chart colours, the shares, the code and files
	 * to take away, and where the palette came from. Before colours are decided, it says how to get there.
	 */
	let { data }: PageProps = $props();

	const draft = $derived(data.draft!);
	const sheet = $derived(data.sheet);
	const look = $derived(lookOf(draft));
	const copy = $derived(copyOf(draft));
	const MODES: Mode[] = ['light', 'dark'];
	const team = useTeam();
	// Which mode's values the brand colour cards list; starts as the page's own.
	let picked = $state<Mode | undefined>();
	const valuesMode = $derived(picked ?? data.mode);
	const downloads = $derived(data.exports.filter((entry) => entry.group === 'theme' || entry.group === 'tokens'));
	const waiting = $derived(draft.options.colors?.length ?? 0);
	// A dark-first brand (Linear) leads with its dark colours.
	const ownMode = $derived<Mode>(draft?.chosen.colors?.ownMode ?? 'light');
	// The lead says what the palette is and where it came from, in the brand's own terms. The reason
	// it was picked is often a comparison with competitors ("apart from Afterpay's mint"): that
	// stays with the team, in "Where the palette came from".
	const lead = $derived.by(() => {
		if (!sheet) return '';
		const from =
			sheet.origin.from === 'captured'
				? `Read from ${draft.name}’s own material`
				: sheet.origin.from === 'person'
					? `Set by the ${draft.name} team`
					: `Worked out from the brand colour ${sheet.recipe.anchor.toUpperCase()}`;
		return `${sheet.title ? `${sheet.title}. ` : ''}${from}, with every value in light and dark.`;
	});
	const failing = $derived(sheet ? MODES.flatMap((mode) => sheet.pairs[mode].filter((pair) => pair.level === 'fail' || (!pair.largeOnly && pair.level === 'large'))) : []);
</script>

<svelte:head>
	<title>Colours · {data.draft?.name ?? 'Brand'} brand</title>
</svelte:head>

{#if !data.draft}
	<PageHeader eyebrow="Brand" title="Colours" lead="Every colour of the brand with its values and its role, in light and dark, with contrast." />
	<Missing title="No brand has been started yet." view="start" tool="start_brand">This page fills in as the brand is decided.</Missing>
{:else}
{#if !sheet}
	<PageHeader eyebrow="Brand" title="Colours" lead="Every colour of {draft.name} with its values and its role, in light and dark, with contrast." />
	<div class="max-w-xl rounded-lg border border-dashed border-border bg-card p-6 text-card-foreground">
		<p class="heading text-xl">No colours are decided yet</p>
		<p class="mt-2 text-muted-foreground">
			{#if waiting}
				{waiting} colour options are on the table. Pick one in the studio and this page fills in by itself.
			{:else}
				Pick the colours in the studio, or bring the brand’s own (its website, a guideline PDF, the logo) and adopt them. Until then the kit is shown in neutral greys.
			{/if}
		</p>
		<div class="mt-4 flex flex-wrap gap-2">
			{#if team()}<Button href={at('/studio?view=colors')}>Open the studio</Button>{/if}
			<Button href={pageHref(at('/kit'), data.mode, data.home)} variant="outline">Back to the overview</Button>
		</div>
	</div>
{:else}
	<PageHeader eyebrow="Brand" title="Colours" {lead}>
		{#snippet actions()}
			<CopyButton text={sheet.css} label="Copy as CSS" />
			<CopyButton text={sheet.tailwind} label="Copy as Tailwind" />
		{/snippet}
	</PageHeader>

	<Section id="brand-colours" title="The brand colours" note={`Click a colour or a value to copy it. Each card shows the colour in ${ownMode} above, the brand’s own mode, and in ${ownMode === 'dark' ? 'light' : 'dark'} below.`}>
		{#snippet actions()}
			<div class="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="List the values of">
				{#each MODES as mode (mode)}
					<button
						type="button"
						class={['rounded-sm px-2.5 py-1 text-xs font-medium transition-colors', valuesMode === mode ? 'bg-primary text-primary-foreground' : 'hover:bg-accent hover:text-accent-foreground']}
						aria-pressed={valuesMode === mode}
						onclick={() => (picked = mode)}>Values in {mode}</button
					>
				{/each}
			</div>
		{/snippet}
		<BrandColours colours={sheet.brand} mode={valuesMode} own={ownMode} />
		<p class="mt-4 max-w-2xl text-sm text-muted-foreground">
			<span aria-hidden="true">*</span> CMYK is an approximation, worked out from the screen colour without a colour profile. A printer
			converts with the profile of its paper and press and gets other numbers: give them the HEX value (or a Pantone match they
			choose) and ask for a proof.
		</p>
	</Section>

	<Section id="roles" title="Every role, light and dark" note="The theme’s colour roles as shadcn/ui names them. Each value is shown on the background of its own mode.">
		<RoleTable groups={sheet.roles} {look} />
	</Section>

	<Section
		id="contrast"
		title="Text on backgrounds"
		note="Measured the WCAG 2 way: 4.5 to 1 for any text (AA), 7 to 1 for AAA, 3 to 1 is enough only for large text and shapes."
	>
		<ContrastTable pairs={sheet.pairs} {look} sample={copy.headline} />
		{#if failing.length}
			<p class="mt-4 max-w-2xl text-sm text-muted-foreground">
				{failing.length === 1 ? 'One pair is' : `${failing.length} pairs are`} below 4.5 to 1. Use {failing.length === 1 ? 'it' : 'them'} for large text or shapes only{#if team()}, or change the
				colours in the studio{/if}.
			</p>
		{/if}
	</Section>

	<Section id="charts" title="Chart colours" note="Five colours for data, in this order. They are told apart by hue and lightness, so neighbours stay distinct.">
		<ChartColours charts={sheet.charts} {look} />
	</Section>

	<Section id="proportions" title="How much of each" note="Roughly how much of a screen each colour covers. The page colour carries most of it; the brand colour is strongest when it is rare.">
		<Proportions shares={sheet.shares} />
	</Section>

	<Section id="use" title="Use the colours" note="Paste them into a project, or take a file that holds them.">
		<UseColours css={sheet.css} tailwind={sheet.tailwind} {downloads} origin={data.origin} />
	</Section>

	<Section id="origin" title="Where the palette came from">
		<PaletteOrigin {sheet} showReason={team()} />
	</Section>
{/if}
{/if}
