<script lang="ts">
	import type { Snippet } from 'svelte';
	import { fontsHref, type Look } from '#lib/theme.ts';
	import type { Mode } from './kit.ts';
	import ModeSwitch from './ModeSwitch.svelte';

	/**
	 * The page around the brand: a neutral canvas and a thin bar. It never takes the brand's look.
	 * A standalone page is a document to be shown elsewhere, so it has nothing to click that would
	 * need this server.
	 */
	let {
		title,
		looks,
		mode,
		standalone = false,
		crumbs,
		actions,
		children
	}: {
		title: string;
		/** Every look shown on the page; their faces are loaded with one stylesheet. */
		looks: Look[];
		mode: Mode;
		standalone?: boolean;
		crumbs: Snippet;
		actions?: Snippet;
		children: Snippet;
	} = $props();
</script>

<svelte:head>
	<title>{title}</title>
	<link rel="stylesheet" href={fontsHref(looks)} />
</svelte:head>

<div class={['chrome min-h-screen bg-background text-foreground', mode]}>
	<header class="no-print sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
		<div class="mx-auto flex h-12 max-w-[84rem] items-center gap-3 px-4 sm:px-6">
			<p class="flex min-w-0 items-center gap-2 text-[13px]">{@render crumbs()}</p>
			{#if !standalone}
				<div class="ms-auto flex shrink-0 items-center gap-2">
					<ModeSwitch {mode} />
					{@render actions?.()}
				</div>
			{/if}
		</div>
	</header>

	<main class="mx-auto max-w-[84rem] px-3 pt-3 pb-20 sm:px-6 sm:pt-6">
		{@render children()}
	</main>
</div>
