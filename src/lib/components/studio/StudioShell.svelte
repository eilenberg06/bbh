<script lang="ts">
	import type { Snippet } from 'svelte';
	import Theme from '#lib/components/brand/Theme.svelte';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { VIEWS, VIEW_NAMES } from '#lib/studio.ts';
	import { fontsHref, lookOf } from '#lib/theme.ts';

	/**
	 * Placeholder shell: a bar with the views, the open panel, and the conversation beside it, all in
	 * the look the brand has so far. Work package "studio-shell" replaces the body and keeps the props.
	 */
	let { studio, main, chat }: { studio: Studio; main: Snippet; chat: Snippet } = $props();
	const look = $derived(lookOf(studio.state.draft));
</script>

<svelte:head>
	<title>{studio.state.draft?.name ?? 'Studio'}</title>
	<link rel="stylesheet" href={fontsHref([look])} />
</svelte:head>

<Theme {look} mode="light" class="min-h-screen">
	<header class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-sm">
		<strong class="heading me-4">{studio.state.draft?.name ?? 'New brand'}</strong>
		{#each VIEWS as view (view)}
			<button
				class={['rounded-md px-2 py-1', studio.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-accent']}
				onclick={() => studio.go(view)}>{VIEW_NAMES[view]}</button
			>
		{/each}
		<span class="ms-auto text-muted-foreground">{studio.state.completeness}%</span>
	</header>
	{#if studio.error}<p class="bg-destructive/10 px-4 py-2 text-sm text-destructive">{studio.error}</p>{/if}
	<div class="grid gap-6 p-4 lg:grid-cols-[1fr_22rem]">
		<main>{@render main()}</main>
		<aside>{@render chat()}</aside>
	</div>
</Theme>
