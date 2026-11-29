<script lang="ts">
	import { at } from '#lib/at.ts';
	import type { Draft } from '#lib/brand.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import { badgeVariants } from '#lib/components/ui/badge/index.ts';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import { serverName } from '#lib/components/kit/build/connect.ts';
	import type { ExportEntry } from '#lib/exports.ts';
	import type { KitPage } from '#lib/kit.ts';
	import type { Look } from '#lib/theme.ts';
	import type { Picture } from './previews.ts';

	/**
	 * The small live picture on an overview card: what the page holds, drawn from the brand as it
	 * stands (its swatches, its faces, its logo, its words), so the overview is a look at the brand
	 * and not a list of links. It sits inside the card's link, so nothing in it can be clicked and
	 * a screen reader skips it; the card's title and sentence say what is behind it.
	 */
	let {
		page,
		draft,
		look,
		logo,
		exports,
		pictures
	}: {
		page: KitPage;
		draft: Draft | null;
		look: Look;
		logo: string | null;
		exports: ExportEntry[];
		pictures: Picture[];
	} = $props();

	const name = $derived(draft?.name ?? 'Brand');
	// The name the Build with AI page adds the server under; the build address is a secret of the
	// brand's team, so the picture names it instead of showing it.
	const server = $derived(serverName(draft));
	const copy = $derived(draft ? copyOf(draft) : { headline: name, body: '', button: 'Get started' });
	const swatches = ['primary', 'secondary', 'accent', 'muted', 'foreground'] as const;
	const charts = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as const;
	const ready = $derived(exports.filter((entry) => !entry.unavailable));
	const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, Math.max(text.slice(0, max).lastIndexOf(' '), max / 2))}…`);
	const families = $derived([...new Set([look.fonts.heading.family, look.fonts.body.family])]);
</script>

<div class="relative flex h-40 items-center justify-center overflow-hidden rounded-lg bg-muted text-foreground select-none" aria-hidden="true">
	{#if (!draft && !['colors', 'typography', 'motion'].includes(page.id)) || (page.id === 'voice' && !draft?.chosen.voice)}
		<!-- Without a brand (or a voice) there are no words to show, and none are made up. -->
		<span class="size-12 rounded-full border border-dashed border-border"></span>
	{:else if page.id === 'story'}
		<div class="grid w-full gap-3 px-6">
			<p class="heading line-clamp-3 text-lg/snug text-pretty">{clip(draft?.strategy.purpose || copy.headline, 120)}</p>
			{#if draft?.chosen.values?.length}
				<p class="flex flex-wrap gap-1.5">
					{#each draft.chosen.values.slice(0, 4) as value (value.value)}
						<span class={badgeVariants({ variant: 'outline' })}>{value.value}</span>
					{/each}
				</p>
			{/if}
		</div>
	{:else if page.id === 'logos'}
		{#if logo}
			<div class="flex h-full w-full items-center justify-center bg-background p-8">
				<img src={logo} alt="" class="max-h-16 max-w-[70%] object-contain" />
			</div>
		{:else}
			<div class="flex h-full w-full items-center justify-center bg-primary p-6 text-primary-foreground">
				<span class="heading truncate text-3xl">{name}</span>
			</div>
		{/if}
	{:else if page.id === 'colors'}
		<div class="grid h-full w-full grid-rows-[1fr_auto]">
			<div class="grid grid-cols-5">
				{#each swatches as token (token)}
					<span class="h-full" style="background-color: var(--{token})"></span>
				{/each}
			</div>
			<div class="grid h-5 grid-cols-5">
				{#each charts as token (token)}
					<span style="background-color: var(--{token})"></span>
				{/each}
			</div>
		</div>
	{:else if page.id === 'typography'}
		<div class="flex w-full items-end justify-between gap-4 px-6">
			<span class="heading text-7xl/none">Aa</span>
			<span class="grid min-w-0 gap-0.5 pb-1 text-end text-sm">
				{#each families as family (family)}<span class="truncate">{family}</span>{/each}
				<span class="truncate font-mono text-xs text-muted-foreground">{look.fonts.mono.family}</span>
			</span>
		</div>
	{:else if page.id === 'voice'}
		<div class="grid w-full gap-2 px-6">
			<p class="heading line-clamp-2 text-xl/snug">“{clip(draft?.chosen.voice?.samples.headline ?? '', 90)}”</p>
			<p class="truncate text-sm text-muted-foreground">{draft?.chosen.voice?.traits.map((t) => t.trait).join(' · ')}</p>
		</div>
	{:else if page.id === 'imagery'}
		{#if pictures.length}
			<div class="grid h-full w-full gap-0.5" style="grid-template-columns: repeat({pictures.length}, minmax(0, 1fr))">
				{#each pictures as picture (picture.src)}
					<img src={at(picture.src)} alt="" loading="lazy" class="h-full w-full object-cover" />
				{/each}
			</div>
		{:else if draft?.chosen.imagery}
			<p class="flex flex-wrap justify-center gap-1.5 px-6">
				{#each draft.chosen.imagery.attributes.slice(0, 5) as attribute (attribute)}
					<span class={badgeVariants({ variant: 'secondary' })}>{attribute}</span>
				{/each}
			</p>
		{:else}
			<!-- Nothing decided and no pictures yet: the same empty mark as the other cards, nothing made up. -->
			<span class="size-12 rounded-full border border-dashed border-border"></span>
		{/if}
	{:else if page.id === 'motion'}
		<div class="motion-beat grid w-full gap-3 px-8">
			<div class="relative h-2 rounded-full bg-accent">
				<span class="motion-dot absolute top-1/2 size-5 -translate-y-1/2 rounded-full bg-primary shadow-sm"></span>
			</div>
			<p class="font-mono text-xs text-muted-foreground">{look.motion.duration} · {look.motion.title}</p>
		</div>
	{:else if page.id === 'components'}
		<div class="grid justify-items-start gap-3 px-6">
			<span class="flex flex-wrap gap-2">
				<span class={buttonVariants({ size: 'sm' })}>{clip(copy.button, 18)}</span>
				<span class={buttonVariants({ size: 'sm', variant: 'outline' })}>More</span>
			</span>
			<span class="flex items-center gap-2">
				<span class={badgeVariants()}>New</span>
				<span class={badgeVariants({ variant: 'secondary' })}>{name}</span>
			</span>
		</div>
	{:else if page.id === 'applications'}
		<div class="grid w-[78%] gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-md">
			<span class="heading line-clamp-2 text-base/snug">{clip(copy.headline, 60)}</span>
			<span class="h-1.5 w-3/4 rounded-full bg-muted"></span>
			<span class={buttonVariants({ size: 'sm', class: 'mt-1 w-fit' })}>{clip(copy.button, 18)}</span>
		</div>
	{:else if page.id === 'downloads'}
		<ul class="grid w-full gap-1.5 px-6 font-mono text-xs">
			{#each ready.slice(0, 4) as entry (entry.file)}
				<li class="truncate rounded-md border border-border bg-background px-2.5 py-1.5">{entry.file}</li>
			{:else}
				<li class="text-muted-foreground">—</li>
			{/each}
		</ul>
	{:else if page.id === 'ai'}
		<div class="w-[85%] rounded-lg border border-border bg-background p-3 font-mono text-[0.6875rem]/5 text-foreground">
			<p class="text-muted-foreground">$ claude mcp add</p>
			<p class="truncate">{server} · the build address</p>
			<p class="mt-1 truncate text-muted-foreground">Build a page for {name}</p>
		</div>
	{/if}
</div>
