<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Download from '@lucide/svelte/icons/download';
	import { at } from '#lib/at.ts';
	import Section from '#lib/components/kit/Section.svelte';
	import Preview from '#lib/components/kit/shell/Preview.svelte';
	import { pageHref, quickDownloads } from '#lib/components/kit/shell/nav.ts';
	import { heroWords, pictures, standing } from '#lib/components/kit/shell/previews.ts';
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import { KIT_GROUPS, KIT_PAGES } from '#lib/kit.ts';
	import { lookOf } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's front page: the brand in its own words and its sign, the files most people come
	 * for, and a card for every page of the kit with a small live look at what is on it.
	 */
	let { data }: PageProps = $props();

	const draft = $derived(data.draft);
	const look = $derived(lookOf(draft));
	const copy = $derived(draft ? heroWords(draft) : null);
	// The logo file that reads on this page's ground; none reads, the name stands in.
	const logo = $derived(data.frameLogo[data.mode]);
	const quick = $derived(quickDownloads(data.exports));
	const kit = $derived(data.exports.find((entry) => entry.file === 'brand-kit.zip' && !entry.unavailable));
	const shown = $derived(pictures(data.sources));
	const pictureCount = $derived(pictures(data.sources, Infinity).length);
	const href = (path: string) => pageHref(at(path), data.mode, data.home);
	const finished = $derived(data.complete && data.published !== null);

	const GROUP_NOTES: Record<(typeof KIT_GROUPS)[number], string> = {
		Brand: 'What the brand stands for, and how it looks, sounds and moves.',
		Build: 'The brand at work, and everything needed to build with it.'
	};
	const groups = KIT_GROUPS.map((group) => ({ group, pages: KIT_PAGES.filter((entry) => entry.group === group) }));
</script>

<svelte:head>
	<title>{draft ? `${draft.name} brand guidelines` : 'Brand guidelines'}</title>
</svelte:head>

<div class="@container">
	{#if !draft || !copy}
		<header class="mb-12 border-b border-border pb-10">
			<p class="eyebrow text-muted-foreground">Brand guidelines</p>
			<h1 class="heading mt-3 max-w-[18ch] text-5xl/[1.05] @3xl:text-6xl/[1.02]">One home for the brand</h1>
			<p class="mt-5 max-w-[56ch] text-lg/7 text-muted-foreground">
				Its story, logo, colours, typefaces, voice and pictures, the components built from them, and every file to take away. It fills in as the brand is decided.
			</p>
		</header>
		<div class="mb-14">
			<Missing title="No brand has been started yet." view="start" tool="start_brand">
				Start with what the brand already has (its website, guidelines, logo files) or with an idea in a few sentences.
			</Missing>
		</div>
	{:else}
		<header class="mb-14 grid items-center gap-10 border-b border-border pb-12 @4xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @4xl:gap-14">
			<div class="min-w-0">
				<p class="eyebrow text-muted-foreground">{draft.name} brand guidelines</p>
				<!-- The brand's own words, in its own language where it is known; the page around them is English. -->
				<h1 lang={draft.language} class="heading mt-3 text-4xl/[1.08] text-pretty @2xl:text-5xl/[1.05] @5xl:text-6xl/[1.02]">{copy.headline}</h1>
				{#if copy.body}<p lang={draft.language} class="mt-5 max-w-[56ch] text-lg/7 text-pretty text-muted-foreground">{copy.body}</p>{/if}
				<div class="no-print mt-8 flex flex-wrap gap-3">
					{#if kit}
						<a class={buttonVariants({ size: 'lg' })} href={at(kit.href)} download data-sveltekit-reload>
							<Download aria-hidden="true" />Download the brand kit
						</a>
					{:else}
						<a class={buttonVariants({ size: 'lg' })} href={href('/kit/downloads')}>
							<Download aria-hidden="true" />Downloads
						</a>
					{/if}
					<a class={buttonVariants({ size: 'lg', variant: 'outline' })} href={href('/kit/story')}>Read the story<ArrowRight aria-hidden="true" /></a>
				</div>
			</div>
			<!-- The sign on the brand's own surface, with the colours it is set with. -->
			<div class="overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-md" aria-hidden="true">
				<div class="flex aspect-[16/10] items-center justify-center p-10">
					{#if logo}
						<img src={logo} alt="" class="max-h-28 max-w-[75%] object-contain" />
					{:else}
						<span class="heading text-center text-5xl/tight text-balance">{draft.name}</span>
					{/if}
				</div>
				<div class="grid h-10 grid-cols-[3fr_2fr_2fr_1fr]">
					<span class="bg-primary"></span>
					<span class="bg-secondary"></span>
					<span class="bg-accent"></span>
					<span class="bg-foreground"></span>
				</div>
			</div>
		</header>

		{#if quick.length}
			<Section id="downloads" title="Quick downloads" note="The files people ask for most. Everything else is on Downloads.">
				{#snippet actions()}
					<a class="text-sm font-medium underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground" href={href('/kit/downloads')}>All downloads</a>
				{/snippet}
				<ul class="grid grid-cols-1 gap-3 @xl:grid-cols-2 @5xl:grid-cols-4">
					{#each quick as entry (entry.file)}
						<li class="min-w-0">
							<a
								href={at(entry.href)}
								download
								data-sveltekit-reload
								class="group flex h-full items-start gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
							>
								<span class="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
									<Download class="size-4" aria-hidden="true" />
								</span>
								<span class="grid min-w-0 gap-1">
									<span class="font-medium">{entry.title}</span>
									<span class="line-clamp-2 text-sm text-muted-foreground">{entry.what}</span>
									<span class="truncate font-mono text-xs text-muted-foreground">{entry.file}</span>
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</Section>
		{/if}
	{/if}

	{#each groups as { group, pages } (group)}
		<Section id={group.toLowerCase()} title={group} note={GROUP_NOTES[group]}>
			<ul class="grid grid-cols-1 gap-4 @xl:grid-cols-2 @5xl:grid-cols-3">
				{#each pages as entry (entry.id)}
					{@const state = standing(entry, draft, data.exports, pictureCount)}
					<li class="min-w-0">
						<a
							href={href(entry.path)}
							class="group grid h-full content-start gap-4 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm transition-shadow hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
						>
							<Preview page={entry} {draft} {look} {logo} exports={data.exports} pictures={shown} />
							<span class="grid gap-1 px-2 pb-2">
								<span class="flex items-baseline justify-between gap-3">
									<span class="heading text-lg/tight">{entry.title}</span>
									<ArrowRight class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
								</span>
								<span class="text-sm/6 text-muted-foreground">{entry.what}</span>
								{#if !finished && !state.ready && state.note}
									<span class="mt-1 text-xs font-medium text-muted-foreground">{state.note}</span>
								{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</Section>
	{/each}
</div>
