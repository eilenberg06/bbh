<script lang="ts">
	import { onMount } from 'svelte';
	import { at } from '#lib/at.ts';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import ExportBrowser from '#lib/components/kit/build/ExportBrowser.svelte';
	import FeaturedCard from '#lib/components/kit/build/FeaturedCard.svelte';
	import { featured, files } from '#lib/components/kit/build/downloads.ts';
	import { pageHref } from '#lib/components/kit/shell/nav.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Downloads page: the brand as files, for a designer or developer who wants one. The
	 * three or four files most people come for lead; every other export follows by group, with a
	 * filter. Each file says what it is, gives its install command with this server's address, and
	 * says why when it cannot be had yet. Built from the exports the server lists, so a format that
	 * is added to the server appears here by itself.
	 */
	let { data }: PageProps = $props();

	// The server knows its address only as the request reached it; behind a proxy that can be the
	// wrong scheme. Once the page runs in the browser, the address bar is the better source.
	let seen = $state<string>();
	onMount(() => {
		seen = location.origin;
	});
	const origin = $derived(seen ?? data.origin);

	const name = $derived(data.draft?.name ?? '');
	const top = $derived(featured(data.exports));
	const ready = $derived(data.exports.filter((entry) => !entry.unavailable).length);
	const total = $derived(data.exports.length);
	const lead = $derived(
		ready === total
			? `${name} as files: ${files(total)}, every one ready. Take everything at once, or just the one you need.`
			: `${name} as files: ${ready} of ${files(total)} are ready; the others say what they are waiting for.`
	);
</script>

<svelte:head>
	<title>Downloads · {name ? `${name} brand` : 'Brand guidelines'}</title>
</svelte:head>

{#if !data.draft}
	<PageHeader eyebrow="Build" title="Downloads" lead="The brand as files: brand.json, tokens, themes, components and the logo pack." />
	<div class="max-w-xl rounded-lg border border-dashed border-border bg-card p-6 text-card-foreground">
		<p class="heading text-xl">No brand has been started yet</p>
		<p class="mt-2 text-muted-foreground">The files are made from the brand’s decisions. Start a brand, and this page fills in as it is decided.</p>
		<div class="mt-4"><Button href={at('/start')}>Start a brand</Button></div>
	</div>
{:else}
	<PageHeader eyebrow="Build" title="Downloads" {lead}>
		{#snippet actions()}
			<Button href={pageHref(at('/kit/ai'), data.mode, data.home)} variant="outline">Build with AI instead</Button>
		{/snippet}
	</PageHeader>

	{#if !data.published}
		<!-- A draft's files answer only to people signed in; a command-line tool sends no cookie. -->
		<p class="-mt-4 mb-10 max-w-2xl rounded-md border border-dashed border-border px-4 py-3 text-sm">
			<span class="font-medium">{name} is still a draft, so these addresses answer only to people signed in:</span>
			<span class="text-muted-foreground">an install command (shadcn, curl) gets the sign-in page until the brand is signed off. Until then, download the file and install it from disk.</span>
		</p>
	{/if}

	{#if top.length}
		<Section id="start-here" title="Start here" note="What most people come for. Everything else is below, by kind.">
			<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
				{#each top as entry, i (entry.file)}
					<FeaturedCard {entry} {origin} primary={i === 0 && !entry.unavailable} />
				{/each}
			</div>
		</Section>
	{/if}

	<Section
		id="all-files"
		title="Every file"
		note="Commands carry this server’s address, so they work as copied. A file that is not ready says what it waits for; it appears here as soon as it can be had."
	>
		<ExportBrowser exports={data.exports} {origin} />
	</Section>
{/if}
