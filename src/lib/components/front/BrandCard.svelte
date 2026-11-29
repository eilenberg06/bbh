<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Shapes from '@lucide/svelte/icons/shapes';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Progress } from '#lib/components/ui/progress/index.ts';
	import type { BrandSummary } from './types.ts';

	/**
	 * One brand on the front door and the team's list: its logo and name, how far along it is,
	 * signed off or draft, and the ways into it. A brand nobody has started yet leads to its start
	 * page instead of the studio. `members` (for our team) lists who belongs to it. The logo came
	 * from a drawing, so it is shown through `<img>` only.
	 */
	let {
		brand,
		members,
		mode = 'light'
	}: { brand: BrandSummary; members?: string[]; mode?: 'light' | 'dark' } = $props();

	const base = $derived(`/b/${brand.slug}`);
	const withMode = (path: string) => (mode === 'dark' ? `${path}?mode=dark` : path);
	const titleId = $derived(`brand-${brand.id}`);
	/** The logo file that reads on this mode's tile, as measured on the server; the logo itself when there is no measure. */
	const shown = $derived(brand.logos ? brand.logos[mode] : brand.logo ? { address: brand.logo } : null);
	const initial = $derived(brand.name.trim().match(/\p{L}|\p{N}/u)?.[0]?.toUpperCase() ?? '');
</script>

<article
	class="grid min-w-0 grid-rows-[auto_1fr_auto] gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm"
	aria-labelledby={titleId}
>
	<div class="flex min-w-0 items-center gap-3">
		<span
			class="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border-(length:--border-width) border-border bg-background"
			style:background-color={shown?.tile}
		>
			{#if shown}
				<img src={shown.address} alt="" class="size-10 object-contain" />
			{:else if brand.logo && initial}
				<span class="heading text-xl" aria-hidden="true">{initial}</span>
			{:else}
				<Shapes class="size-5 text-muted-foreground" aria-hidden="true" />
			{/if}
		</span>
		<div class="grid min-w-0 gap-1">
			<h3 id={titleId} class="heading truncate text-lg">{brand.name}</h3>
			<p class="truncate font-mono text-xs text-muted-foreground">/b/{brand.slug}</p>
		</div>
		<Badge variant={brand.signedOff ? 'default' : 'outline'} class="ms-auto">{brand.signedOff ? 'Signed off' : brand.started ? 'Draft' : 'Not started'}</Badge>
	</div>

	<div class="grid content-start gap-2">
		{#if brand.started}
			<div class="flex items-baseline justify-between gap-3 text-sm">
				<span class="text-muted-foreground">{brand.current ? `Now: ${brand.current}` : 'Every step is done'}</span>
				<span class="shrink-0 tabular-nums">{brand.passed} of {brand.total}</span>
			</div>
			<Progress
				value={brand.passed}
				max={brand.total || 1}
				aria-label="Steps done in {brand.name}"
				aria-valuetext="{brand.passed} of {brand.total} steps done"
			/>
		{:else}
			<p class="text-sm text-muted-foreground">Not started yet: bring what the brand has, or the idea.</p>
		{/if}
		{#if members}
			<p class="text-xs break-all text-muted-foreground">
				{members.length ? `People: ${members.join(', ')}` : 'Nobody belongs to it yet. Invite its owner from its team page.'}
			</p>
		{/if}
	</div>

	<div class="flex flex-wrap gap-2">
		{#if brand.started}
			<Button size="sm" href={withMode(`${base}/studio`)}>Open the studio<ArrowRight /><span class="sr-only"> of {brand.name}</span></Button>
			<Button size="sm" variant="outline" href={withMode(`${base}/kit`)}>Brand kit<span class="sr-only"> of {brand.name}</span></Button>
		{:else}
			<Button size="sm" href={withMode(`${base}/start`)}>Start<ArrowRight /><span class="sr-only"> {brand.name}</span></Button>
		{/if}
		<Button size="sm" variant="ghost" href={withMode(`${base}/team`)}>Team<span class="sr-only"> of {brand.name}</span></Button>
	</div>
</article>
