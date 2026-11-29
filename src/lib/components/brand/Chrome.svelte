<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import { fontFaceCss, fontsHref, type Look } from '#lib/theme.ts';
	import type { Mode } from './kit.ts';
	import ModeSwitch from './ModeSwitch.svelte';

	/**
	 * The page around the brand: a neutral canvas and a thin bar. It never takes the brand's look.
	 * A standalone page is a document to be shown elsewhere, so it has nothing to click that would
	 * need this server. The faces of every look are loaded here: Google's stylesheet for those on
	 * Google Fonts, `@font-face` rules for a brand's own font files.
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

	const href = $derived(fontsHref(looks));
	// A brand's own font files are addresses of this app; a standalone document is opened elsewhere,
	// so it gets them whole. The rules are built by fontFaceCss from checked parts only (address,
	// weight, style, family name), never from captured CSS text, so they may go into a <style>.
	const faces = $derived(fontFaceCss(looks, (url) => (standalone ? new URL(at(url), page.url.origin).href : at(url))));
</script>

<svelte:head>
	<title>{title}</title>
	{#if href}<link rel="stylesheet" {href} />{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

<div class={['chrome min-h-screen bg-background text-foreground', mode]}>
	{#if !standalone}
		<!-- The first Tab stop: past the header's links straight into the page, as the studio and the kit do. -->
		<a
			href="#content"
			class="no-print sr-only z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
			>Skip to the content</a
		>
	{/if}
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

	<main id="content" tabindex="-1" class="mx-auto max-w-[84rem] px-3 pt-3 pb-20 outline-none sm:px-6 sm:pt-6">
		{@render children()}
	</main>
</div>
