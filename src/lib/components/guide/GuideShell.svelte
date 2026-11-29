<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Clock from '@lucide/svelte/icons/clock';
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import type { Snippet } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import BrandMark from '#lib/components/studio/shell/BrandMark.svelte';
	import { darkGround, framePick, ownMode, personError, wearOnBody } from '#lib/components/studio/shell/frame.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { canPutOff, guideProgress, stepId, viewOfStep } from '#lib/guide.ts';
	import { lookSoFar } from '#lib/look-so-far.ts';
	import { fontFaceCss, fontsHref as fontsLink } from '#lib/theme.ts';
	import type { Guide } from './guide.svelte.ts';
	import TalkButton from './TalkButton.svelte';

	/**
	 * The guide's frame: the whole screen in the look the brand has so far, a slim line at the top
	 * (the brand's mark and name, how far it is, light or dark, the way into the studio), the one
	 * screen in the middle, and under it the way back and, where the screen may wait, "Later".
	 * Nothing else is on the page but the microphone, held to talk the screen through with the
	 * assistant: no list of steps, no conversation, no second question.
	 */
	let {
		guide,
		screen,
		width = 'text',
		children
	}: {
		guide: Guide;
		/** The screen's key, for scripts that walk the guide. */
		screen: string;
		/** How wide the screen may be: a readable measure, room for a row of tiles, or the whole width for options side by side. */
		width?: 'text' | 'wide' | 'full';
		children: Snippet<['light' | 'dark']>;
	} = $props();
	const MEASURE = { text: 'max-w-3xl', wide: 'max-w-6xl', full: 'max-w-[110rem]' } as const;

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const look = $derived(lookSoFar(draft, studio.state.preview?.look));
	const fontsHref = $derived(fontsLink([look]));
	const faces = $derived(fontFaceCss([look], at));
	const progress = $derived(guideProgress(studio.state));
	const step = $derived(guide.shown);
	const later = $derived(!guide.lookingBack && canPutOff(studio.state, step));
	const footed = $derived(guide.canGoBack || guide.lookingBack || later);
	/** The footer's height: what the microphone says stands over the footer first, and only the rest over the screen. */
	let foot = $state(0);

	// The mode the person picked; until they do, the brand's own. In the address, so a reload keeps it.
	const asked = page.url.searchParams.get('mode');
	let picked = $state<'light' | 'dark' | null>(asked === 'dark' || asked === 'light' ? asked : null);
	const own = $derived(ownMode(draft, studio.state.preview));
	const mode = $derived(picked ?? own);

	function toggle() {
		picked = mode === 'dark' ? 'light' : 'dark';
		const url = new URL(location.href);
		if (picked !== own) url.searchParams.set('mode', picked);
		else url.searchParams.delete('mode');
		try {
			replaceState(url, page.state);
		} catch {
			// Before the router has started: the mode still changes, only the address does not say so.
		}
	}

	$effect(() => wearOnBody(look, mode));

	// The logo in the bar, as the studio shows it: the chosen one, else the one read from the material.
	let wordmark = $state(false);
	const onDark = $derived(draft?.chosen.logo === undefined ? undefined : at(`/brand/export/logo-on-dark.svg?logo=${draft.chosen.logo}`));
	const onLight = $derived(draft?.chosen.logo === undefined ? undefined : at(`/brand/export/logo-mono-black.svg?logo=${draft.chosen.logo}`));
	const readLogo = $derived(studio.state.logo ? null : (studio.state.preview?.logo ?? null));
	const barLogo = $derived(studio.state.logo ? at(studio.state.logo) : readLogo ? at(readLogo) : null);
	const name = $derived(draft?.name ?? guide.name);
</script>

<svelte:head>
	{#if fontsHref}
		<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
		<link rel="stylesheet" href={fontsHref} />
	{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

<Theme {look} {mode} class="flex min-h-dvh flex-col bg-background text-foreground transition-colors">
	<a
		href="#guide-main"
		class="sr-only rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
		>Skip to the question</a
	>

	<header class="border-b border-border">
		<div class="flex h-14 min-w-0 items-center gap-2 px-4 sm:gap-3 sm:px-6">
			<div class="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
				<BrandMark
					logo={barLogo}
					alone={readLogo !== null}
					{name}
					{onDark}
					{onLight}
					dark={darkGround(look.colors[mode].background)}
					grounds={{ light: look.colors.light.background, dark: look.colors.dark.background }}
					picked={framePick(studio.state, mode, at)}
					bind:wordmark
				/>
				{#if !wordmark && name}<span class="heading truncate text-base" lang={draft?.language}>{name}</span>{/if}
			</div>

			<div class="flex shrink-0 items-center gap-1 sm:gap-3">
				{#if draft}
					<div class="flex items-center gap-2">
						<span
							class="block h-1.5 w-12 overflow-hidden rounded-full bg-muted sm:w-32"
							role="progressbar"
							aria-label="How far the brand is"
							aria-valuemin={0}
							aria-valuemax={progress.of}
							aria-valuenow={progress.done}
							aria-valuetext="{progress.done} of {progress.of}"
						>
							<span class="block h-full rounded-full bg-primary transition-all" style:width="{progress.of ? (progress.done / progress.of) * 100 : 0}%"></span>
						</span>
						<span class="text-xs whitespace-nowrap text-muted-foreground tabular-nums max-sm:hidden" aria-hidden="true">{progress.done} of {progress.of}</span>
					</div>
				{/if}
				<button
					type="button"
					class="inline-flex size-9 shrink-0 items-center justify-center rounded-md transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
					aria-label={mode === 'dark' ? 'Switch to light' : 'Switch to dark'}
					title={mode === 'dark' ? 'Light' : 'Dark'}
					onclick={toggle}
				>
					{#if mode === 'dark'}<Sun class="size-4" aria-hidden="true" />{:else}<Moon class="size-4" aria-hidden="true" />{/if}
				</button>
				<Button variant="ghost" size="sm" class="shrink-0" href={at(`/studio?view=${viewOfStep(step, studio.state)}`)}>
					<span class="max-sm:sr-only">Open in the studio</span><span class="sm:hidden" aria-hidden="true">Studio</span><ArrowRight aria-hidden="true" />
				</Button>
			</div>
		</div>
	</header>

	<main id="guide-main" data-screen={screen} style:--guide-foot="{footed ? foot : 0}px" class={['mx-auto flex w-full min-w-0 flex-1 flex-col px-4 pt-6 pb-8 sm:px-6 sm:pt-8 lg:pt-10', MEASURE[width]]}>
		{#if studio.error}
			<p class="mb-6 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{personError(studio.error)}</p>
		{/if}
		{@render children(mode)}
	</main>

	{#if footed}
		<footer class="border-t border-border" bind:offsetHeight={foot}>
			<div class={['mx-auto flex w-full flex-wrap items-center gap-2 px-4 py-2 sm:px-6', MEASURE[width]]} data-rise style:--rise="6">
				{#if guide.canGoBack}
					<Button variant="ghost" size="sm" onclick={() => guide.goBack()}><ArrowLeft aria-hidden="true" />Back</Button>
				{/if}
				{#if guide.lookingBack}
					<Button variant="outline" size="sm" class="ms-auto" onclick={() => guide.leave()}>Go on where you were<ArrowRight aria-hidden="true" /></Button>
				{:else if later}
					<Button variant="ghost" size="sm" class="ms-auto" onclick={() => guide.putOff(stepId(step))}>
						<Clock aria-hidden="true" />Later
					</Button>
				{/if}
			</div>
		</footer>
	{/if}

	<!-- Inside the theme, so the microphone wears the brand's look like the rest of the screen. -->
	<TalkButton {guide} {screen} />
</Theme>

<style>
	/*
	 * On a wide screen the microphone floats over the page's end. What it says (a line, a card to
	 * confirm) must not lie on the screen's content, so the main column ends above it: by the
	 * height TalkButton measures (`--talk-room`, nothing while it only shows its button), less the
	 * footer, which is under it already. On a small screen the page itself ends later instead.
	 */
	@media (width >= 48rem) {
		main {
			padding-bottom: max(2rem, calc(var(--talk-room, 0px) - var(--guide-foot, 0px)));
		}
	}

	/*
	 * Within a screen, a light stagger as it arrives: the question, then the answers one after the
	 * other, then the quieter rows. At the brand's entrance speed, kept short; with reduced motion,
	 * nothing moves.
	 */
	@keyframes -global-guide-rise {
		from {
			opacity: 0;
			translate: 0 0.75rem;
		}
	}
	:global([data-rise]) {
		animation: guide-rise min(var(--duration-entrance, var(--duration)), 380ms) var(--easing-entrance, var(--easing)) both;
		animation-delay: calc(min(var(--rise, 0), 6) * 50ms);
	}
	@media (prefers-reduced-motion: reduce) {
		:global([data-rise]) {
			animation: none;
		}
	}
</style>
