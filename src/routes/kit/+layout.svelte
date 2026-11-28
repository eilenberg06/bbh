<script lang="ts">
	// Tailwind and the shadcn variables, as under /brand. The voice page at / stays unstyled.
	import '../../app.css';
	import { page } from '$app/state';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { KIT_GROUPS, KIT_PAGES } from '#lib/kit.ts';
	import { fontsHref, lookOf } from '#lib/theme.ts';
	import type { LayoutProps } from './$types';

	/**
	 * Placeholder shell of the kit: the navigation from `KIT_PAGES` and the page, in the brand's
	 * look. Work package "kit-shell" replaces the body; the pages do not depend on what is in here.
	 */
	let { data, children }: LayoutProps = $props();
	const look = $derived(lookOf(data.draft));
	const query = $derived(data.mode === 'dark' ? '?mode=dark' : '');
</script>

<svelte:head>
	<title>{data.draft ? `${data.draft.name} brand` : 'Brand kit'}</title>
	<link rel="stylesheet" href={fontsHref([look])} />
</svelte:head>

<Theme {look} mode={data.mode} class="min-h-screen">
	<div class="mx-auto grid max-w-[84rem] gap-8 px-4 py-6 md:grid-cols-[13rem_1fr]">
		<nav class="grid content-start gap-4 text-sm">
			<a class="heading text-lg" href="/kit{query}">{data.draft?.name ?? 'Brand kit'}</a>
			{#each KIT_GROUPS as group (group)}
				<div class="grid gap-1">
					<p class="eyebrow text-muted-foreground">{group}</p>
					{#each KIT_PAGES.filter((entry) => entry.group === group) as entry (entry.id)}
						<a
							class={['rounded-md px-2 py-1', page.url.pathname === entry.path ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60']}
							href="{entry.path}{query}">{entry.title}</a
						>
					{/each}
				</div>
			{/each}
		</nav>
		<main class="min-w-0">
			{#if !data.draft}
				<p class="text-muted-foreground">No brand has been started yet. <a class="underline" href="/start">Start one.</a></p>
			{:else}
				{@render children()}
			{/if}
		</main>
	</div>
</Theme>
