<script lang="ts">
	// Tailwind and the shadcn variables, as under /brand. The voice page at / stays unstyled.
	import '../../app.css';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import BodyTheme from '#lib/components/kit/shell/BodyTheme.svelte';
	import DraftBanner from '#lib/components/kit/shell/DraftBanner.svelte';
	import Footer from '#lib/components/kit/shell/Footer.svelte';
	import PhoneBar from '#lib/components/kit/shell/PhoneBar.svelte';
	import Sidebar from '#lib/components/kit/shell/Sidebar.svelte';
	import { isBare, pageHref } from '#lib/components/kit/shell/nav.ts';
	import { isTeam, provideViewer, viewerOf } from '#lib/components/kit/shell/viewer.ts';
	import { fontFaceCss, fontsHref, lookOf, themeVars } from '#lib/theme.ts';
	import type { LayoutProps } from './$types';

	/**
	 * The brand kit as a site of the brand's own: its sign and name, the pages from `KIT_PAGES` as a
	 * sidebar on wide screens and a sheet on phones, light and dark, a line for the team while the
	 * design system is a draft, and a footer with the date. All of it in the brand's look; nothing
	 * in it speaks of the tool the kit was made with, since partners and agencies read it.
	 *
	 * Every page renders, with or without a brand: each says for itself what is not there yet.
	 * The printed kit and single pieces rendered for a picture (`?only=`) get the look, not the site.
	 */
	let { data, children }: LayoutProps = $props();

	// The public reads a published kit: what is for the team (the draft line, the studio) is left out.
	const viewer = $derived(viewerOf(data));
	const team = $derived(isTeam(viewer));
	provideViewer(() => viewer);

	const look = $derived(lookOf(data.draft));
	const name = $derived(data.draft?.name ?? null);
	// As in `Chrome`: Google's stylesheet for the faces it has (empty when none), and `@font-face`
	// rules for the brand's own files, built by `fontFaceCss` from checked parts only.
	const fonts = $derived(fontsHref([look]));
	const faces = $derived(fontFaceCss([look], at));
	const bare = $derived(isBare(page.url, at('/kit/print')));
	const home = $derived(pageHref(at('/kit'), data.mode, data.home));
	// The logo file that reads on this page's ground (the logo pack's version where the logo itself
	// does not); none reads, the name is set instead.
	const logo = $derived(data.frameLogo[data.mode]);
	const description = $derived(data.draft ? copyOf(data.draft).body : '');
	const background = $derived(themeVars(look, data.mode)['--background']);
	// Buttons take their own radius where the brand has one (pill buttons beside cards with small
	// corners). Set here until the theme carries `--radius-button` itself; buttons fall back to the radius.
	const buttonRadius = $derived(look.roundness.buttonRadius);
</script>

<svelte:head>
	<title>{name ? `${name} brand guidelines` : 'Brand guidelines'}</title>
	{#if fonts}<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" /><link rel="stylesheet" href={fonts} />{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
	{#if data.logo}<link rel="icon" href={data.logo} />{/if}
	{#if description}<meta name="description" content={description} />{/if}
	<meta name="theme-color" content={background} />
	{#if data.draft && !data.published}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<BodyTheme {look} mode={data.mode} />

{#if bare}
	<Theme {look} mode={data.mode} class="min-h-screen">
		<div class="contents" style:--radius-button={buttonRadius}>{@render children()}</div>
	</Theme>
{:else}
	<!--
		The phone bar is exactly 3.5rem high and sticks to the top; the wide layout has no bar. Pages
		put their own sticky parts below it through --kit-sticky-top.
	-->
	<Theme {look} mode={data.mode} class="min-h-screen [--kit-sticky-top:3.5rem] lg:[--kit-sticky-top:0px]">
		<a
			href="#content"
			class="sr-only z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
			>Skip to the content</a
		>
		<div id="top" class="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
			<Sidebar name={name ?? 'Brand guidelines'} {logo} {home} mode={data.mode} own={data.home} />
			<PhoneBar name={name ?? 'Brand guidelines'} {logo} {home} mode={data.mode} own={data.home} />
			<div class="flex min-h-dvh min-w-0 flex-col">
				{#if data.draft && team}
					<DraftBanner findings={data.findings} gates={data.gates} complete={data.complete} published={data.published} />
				{/if}
				<main id="content" tabindex="-1" class="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 pt-8 pb-16 outline-none sm:px-8 sm:pt-12 lg:px-12 lg:pt-14">
					<!-- A page that cannot draw itself (one that has no empty state yet) leaves the site around it standing. -->
					<svelte:boundary onerror={(error) => console.error('[kit] a page failed to render:', error)}>
						<div class="contents" style:--radius-button={buttonRadius}>{@render children()}</div>
						{#snippet failed()}
							<div class="max-w-2xl rounded-lg border border-dashed border-border px-5 py-8 sm:px-8">
								{#if data.draft}
									<p class="heading text-xl/7">This page cannot be shown right now.</p>
									<p class="mt-2 text-muted-foreground">The rest of the guidelines are in the navigation.</p>
								{:else}
									<p class="heading text-xl/7">No brand has been started yet.</p>
									<p class="mt-2 text-muted-foreground">This page fills in as the brand is decided.</p>
									{#if team}<a
										class="no-print mt-4 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
										href={at('/start')}>Start a brand</a
									>{/if}
								{/if}
							</div>
						{/snippet}
					</svelte:boundary>
				</main>
				<Footer {name} published={data.published} asOf={data.asOf} mode={data.mode} own={data.home} />
			</div>
		</div>
	</Theme>
{/if}
