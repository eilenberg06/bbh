<script lang="ts">
	import { STEPS, missingStrategy, type Step } from '#lib/brand.ts';
	import { STEP_NAMES, copyOf, describe } from '#lib/components/brand/kit.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { at } from '#lib/at.ts';
	import type { View } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import type { Look } from '#lib/theme.ts';
	import BrandMark from './BrandMark.svelte';
	import { framePick } from './frame.ts';

	/**
	 * The brand so far, in the drawer: its name and words, the colours and faces in use, and every
	 * decision in a line with where it came from. A line opens its panel.
	 */
	let { studio, look, mode, onpick }: { studio: Studio; look: Look; mode: 'light' | 'dark'; onpick?: () => void } = $props();

	const draft = $derived(studio.state.draft);
	const copy = $derived(draft ? copyOf(draft) : null);
	const SWATCHES = ['primary', 'secondary', 'accent', 'background', 'foreground'] as const;

	function go(view: View) {
		studio.go(view);
		onpick?.();
	}

	type Row = { view: View; name: string; text: string | undefined; captured: boolean; stale: boolean };
	const rows = $derived.by((): Row[] => {
		if (!draft) return [];
		const gaps = missingStrategy(draft).length;
		const origin = (area: Step | 'strategy' | 'logo') => draft.origins?.[area]?.from === 'captured';
		return [
			{ view: 'strategy', name: 'Strategy', text: gaps ? (gaps === 7 ? undefined : `${7 - gaps} of 7 sections`) : 'All seven sections', captured: origin('strategy'), stale: false },
			...STEPS.map((step) => ({ view: step, name: STEP_NAMES[step], text: describe(draft, step), captured: origin(step), stale: draft.stale.includes(step) })),
			{ view: 'logo', name: 'Logo', text: draft.chosen.logo === undefined ? undefined : `Logo ${draft.chosen.logo}`, captured: origin('logo'), stale: false }
		];
	});
</script>

{#if !draft}
	<div class="grid gap-3 p-5 text-sm">
		<p class="heading text-lg">Nothing decided yet</p>
		<p class="text-muted-foreground">
			Bring what the brand already has, or start from an idea. Every decision shows up here as it is made, and the studio takes on its look.
		</p>
		<div><Button size="sm" onclick={() => go('collect')}>Collect material</Button></div>
	</div>
{:else}
	<div class="grid gap-6 p-5">
		<div class="flex items-start gap-3">
			<BrandMark logo={studio.state.logo ? at(studio.state.logo) : null} picked={framePick(studio.state, mode, at)} name={draft.name} class="size-12 text-lg" />
			<div class="grid min-w-0 gap-1">
				<p class="heading truncate text-xl" lang={draft.language}>{draft.name}</p>
				<p class="text-xs text-muted-foreground">
					{draft.path === 'existing' ? 'Built from its own material' : 'Built from an idea'}{draft.published ? ' · signed off' : ''}
				</p>
			</div>
		</div>

		{#if copy}
			<div class="grid gap-2 rounded-lg border bg-card p-4 text-card-foreground shadow-sm" lang={draft?.language}>
				<p class="heading text-lg leading-snug">{copy.headline}</p>
				{#if copy.body}<p class="text-sm text-muted-foreground">{copy.body}</p>{/if}
				<div><span class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">{copy.button}</span></div>
			</div>
		{/if}

		<div class="grid gap-2">
			<p class="text-xs font-medium text-muted-foreground">In use now</p>
			<div class="flex gap-1.5" role="list" aria-label="Colours">
				{#each SWATCHES as token (token)}
					<span role="listitem" class="h-8 flex-1 rounded-md border transition-colors" style:background-color={look.colors[mode][token]} title={token}></span>
				{/each}
			</div>
			<p class="text-sm">
				<span class="heading">{look.fonts.heading.family}</span>
				{#if look.fonts.body.family !== look.fonts.heading.family}<span class="text-muted-foreground"> with</span> {look.fonts.body.family}{/if}
				<!-- Values, not titles: a captured decision's title names its source ("As on …"), which reads oddly here. -->
				<span class="text-muted-foreground"> · corners {look.roundness.radius} · motion {look.motion.duration}</span>
			</p>
		</div>

		<div class="grid gap-1">
			<p class="text-xs font-medium text-muted-foreground">Decisions</p>
			<ul class="grid">
				{#each rows as row (row.view)}
					<li>
						<button type="button" class="grid w-full gap-0.5 rounded-md px-2 py-2 text-start transition-colors hover:bg-accent" onclick={() => go(row.view)}>
							<span class="flex items-center gap-2 text-sm font-medium">
								{row.name}
								{#if row.captured}<Badge variant="secondary">From your material</Badge>{/if}
								{#if row.stale}<Badge variant="outline">Second look</Badge>{/if}
							</span>
							<span class={['line-clamp-2 text-sm', row.text ? 'text-foreground/80' : 'text-muted-foreground italic']}>{row.text ?? 'Not decided yet'}</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>

		<div class="flex flex-wrap gap-2">
			<Button size="sm" variant="outline" href={at('/kit')}>Open the brand kit</Button>
			<Button size="sm" variant="ghost" href={at('/brand')}>Brand page</Button>
		</div>
	</div>
{/if}
