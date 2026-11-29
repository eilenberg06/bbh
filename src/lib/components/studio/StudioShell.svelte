<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Menu from '@lucide/svelte/icons/menu';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Moon from '@lucide/svelte/icons/moon';
	import PanelRight from '@lucide/svelte/icons/panel-right';
	import Sun from '@lucide/svelte/icons/sun';
	import X from '@lucide/svelte/icons/x';
	import { onMount, tick, untrack, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { VIEW_NAMES, viewFor } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { at, brandSlug } from '#lib/at.ts';
	import { lookSoFar } from '#lib/look-so-far.ts';
	import { fontFaceCss, fontsHref as fontsLink } from '#lib/theme.ts';
	import BrandMark from './shell/BrandMark.svelte';
	import BrandSoFar from './shell/BrandSoFar.svelte';
	import Notices from './shell/Notices.svelte';
	import Sheet from './shell/Sheet.svelte';
	import GateStrip from './shell/GateStrip.svelte';
	import Stepper from './shell/Stepper.svelte';
	import { busyLine, darkGround, framePick, ownMode, elapsedText, gateEntries, gateOfView, looseViews, viewStatus, wearOnBody } from './shell/frame.ts';

	/**
	 * The studio's frame: the brand's name, mark and completeness in the bar, the gates as a stepper
	 * with the views inside each, the open panel, the conversation as a dock that can be closed,
	 * errors and notices, and a drawer with the brand so far.
	 *
	 * The whole frame wears the look the brand has so far and changes with every decision: the
	 * colours and the corners glide to the new values (the variables are registered below so they
	 * can be animated), the faces are loaded as soon as they are chosen. Where nothing is decided yet
	 * it wears what the brand's own material shows (`lookSoFar` with the state's `preview`: a website
	 * that was read dresses the studio before it is adopted), with the material's logo in the bar;
	 * with neither it is shadcn's neutral look. A band in the brand colour runs under the bar.
	 * `<body>` gets the same variables, so a menu or dialog that opens there is in the brand too.
	 */
	let { studio, main, chat }: { studio: Studio; main: Snippet; chat: Snippet } = $props();

	const look = $derived(lookSoFar(studio.state.draft, studio.state.preview?.look));
	const draft = $derived(studio.state.draft);
	/** The brand's name: the draft's own, else the one typed at `/new` (in the state), so the bar never calls a named brand "New brand". */
	const name = $derived(draft?.name ?? (studio.state.name || undefined));
	// As in `Chrome`: Google's stylesheet for the faces it has (empty when none is there), and
	// `@font-face` rules for the brand's own files, built by `fontFaceCss` from checked parts only.
	const fontsHref = $derived(fontsLink([look]));
	const faces = $derived(fontFaceCss([look], at));
	const entries = $derived(gateEntries(studio.state));
	const loose = $derived(looseViews(entries));
	const active = $derived(gateOfView(entries, studio.view));
	const status = $derived(viewStatus(studio.state, studio.view));
	/** Where the work goes on, when that is not the open panel. */
	const upNext = $derived.by(() => {
		const next = viewFor(studio.state);
		// A signed-off brand has nothing "next" in the finish; pointing there from every panel is noise.
		if (next === 'finish' && draft?.published) return null;
		return draft && next !== studio.view && next !== 'collect' ? next : null;
	});

	// ---------- light and dark ----------

	/** In the address (`?mode=dark`), so a reload or a shared link keeps it. */
	const asked = page.url.searchParams.get('mode');
	/** The mode the person picked; until they do, the brand's own (a dark-first brand opens dark), decided or as its material shows it. */
	let picked = $state<'light' | 'dark' | null>(asked === 'dark' || asked === 'light' ? asked : null);
	const own = $derived(ownMode(draft, studio.state.preview));
	const mode = $derived(picked ?? own);

	// ---------- drawers and the dock ----------

	let drawer = $state(false);
	let gatesOpen = $state(false);
	/** The chosen logo already says the name, so the top bar does not set it again beside it. */
	let wordmark = $state(false);
	// The logo pack's version for dark grounds, with the chosen logo's number so a new choice is not taken from the cache.
	const onDark = $derived(draft?.chosen.logo === undefined ? undefined : at(`/brand/export/logo-on-dark.svg?logo=${draft.chosen.logo}`));
	const onLight = $derived(draft?.chosen.logo === undefined ? undefined : at(`/brand/export/logo-mono-black.svg?logo=${draft.chosen.logo}`));
	/** Until a logo is chosen: the one read from the brand's material, which has no other versions yet. */
	const readLogo = $derived(studio.state.logo ? null : (studio.state.preview?.logo ?? null));
	const barLogo = $derived(studio.state.logo ? at(studio.state.logo) : readLogo ? at(readLogo) : null);
	/** The chosen logo's file measured to read on this mode's page (`frameLogo` in the state), or `null` when none does. */
	const framed = $derived(framePick(studio.state, mode, at));
	/** On wide screens the conversation sits beside the panel; this says whether it is open there. */
	let docked = $state(untrack(() => studio.state.agent));
	/** On narrower screens it slides in over the panel. */
	let overlay = $state(false);
	let wide = $state(false);
	// Kept per brand: a person working on two brands may want the conversation open in one only.
	const DOCK_KEY = `studio.dock:${brandSlug() ?? ''}`;

	onMount(() => {
		try {
			const kept = localStorage.getItem(DOCK_KEY);
			if (kept !== null) docked = kept === 'open';
		} catch {
			// No storage (a private window): the default stands.
		}
		const query = matchMedia('(min-width: 90rem)');
		const follow = () => {
			wide = query.matches;
			if (wide) overlay = false;
		};
		follow();
		query.addEventListener('change', follow);
		return () => query.removeEventListener('change', follow);
	});

	function setDocked(value: boolean) {
		docked = value;
		try {
			localStorage.setItem(DOCK_KEY, value ? 'open' : 'closed');
		} catch {
			// Remembered for this page only.
		}
	}

	const chatShown = $derived(wide ? docked : overlay);

	/*
	 * The pill is the one way in, the conversation's own X (or Escape) the way out. Opening puts the
	 * keyboard in the conversation; closing gives it back to the pill, which shows again.
	 */
	let dock = $state<HTMLElement>();
	let pill = $state<HTMLButtonElement>();

	async function openChat(focus = true) {
		if (wide) setDocked(true);
		else overlay = true;
		if (!focus) return;
		await tick();
		(dock?.querySelector<HTMLElement>('textarea, input') ?? dock?.querySelector<HTMLElement>('button'))?.focus();
	}

	async function closeChat() {
		const inside = Boolean(dock?.contains(document.activeElement));
		if (wide) setDocked(false);
		else overlay = false;
		await tick();
		if (inside || document.activeElement === document.body) pill?.focus();
	}

	/*
	 * A panel that asks the assistant for something ("Ask the agent for three") is answered in the
	 * conversation, so it shows: docked beside the panel it opens quietly; over the panel it takes
	 * the keyboard as the pill would.
	 */
	let heard = untrack(() => studio.messages.length);
	$effect(() => {
		const count = studio.messages.length;
		const last = studio.messages[count - 1];
		const grew = count > heard;
		heard = count;
		if (grew && last?.role === 'user' && !untrack(() => chatShown)) untrack(() => openChat(!wide));
	});

	// ---------- the address follows the view and the mode ----------

	$effect(() => {
		const url = new URL(location.href);
		url.searchParams.set('view', studio.view);
		// Only a mode that is not the brand's own goes in the address.
		if (mode !== own) url.searchParams.set('mode', mode);
		else url.searchParams.delete('mode');
		if (url.href === location.href) return;
		// A shallow replace: the address changes, nothing loads again and no history entry is added.
		goto(url, { state: untrack(() => page.state), shallow: true, replace: true }).catch(() => {
			// Before the router has started; the next change writes it.
		});
	});

	// A new panel starts at its top: picked from the stepper half way down the review, it would
	// otherwise open somewhere in its middle.
	let shownView = untrack(() => studio.view);
	let fromReview = $state(false);
	$effect(() => {
		const view = studio.view;
		if (view === shownView) return;
		// Sent from the review to a step (a finding's way out put options there): the way back stays in sight.
		fromReview = shownView === 'review';
		shownView = view;
		// What was said about the last panel does not follow the person into the next one.
		untrack(() => {
			studio.error = null;
			studio.notice = null;
		});
		if (scrollY > 0) scrollTo({ top: 0 });
	});

	// ---------- what is running ----------

	const busyText = $derived(busyLine(studio.busy));
	let busySince = 0;
	let elapsed = $state('');
	$effect(() => {
		if (!busyText) {
			busySince = 0;
			elapsed = '';
			return;
		}
		if (!busySince) busySince = Date.now();
		const timer = setInterval(() => (elapsed = elapsedText((Date.now() - busySince) / 1000)), 1000);
		return () => clearInterval(timer);
	});

	// ---------- the look outside the frame ----------

	$effect(() => wearOnBody(look, mode));

	const gateCount = $derived(entries.length);
</script>

<svelte:head>
	<title>{name ? `${name} · Studio` : 'Studio'}</title>
	{#if fontsHref}
		<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
		<link rel="stylesheet" href={fontsHref} />
	{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape' && !drawer && !gatesOpen && (overlay || (chatShown && dock?.contains(document.activeElement)))) closeChat();
	}}
/>

<Theme {look} {mode} class="studio-frame flex min-h-dvh flex-col">
	<a
		href="#studio-main"
		class="sr-only rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
		>Skip to the panel</a
	>

	<header class="sticky top-0 z-30 border-b bg-background/90 backdrop-blur-md transition-colors">
		<div class="flex h-14 items-center gap-2 px-3 sm:px-4">
			<button
				type="button"
				class="inline-flex size-9 items-center justify-center rounded-md transition-colors hover:bg-accent lg:hidden"
				aria-label="Show the gates"
				onclick={() => (gatesOpen = true)}><Menu class="size-5" aria-hidden="true" /></button
			>

			<button
				type="button"
				class="flex min-w-0 items-center gap-2.5 rounded-md py-1 pe-2 ps-1 text-start transition-colors hover:bg-accent"
				onclick={() => (drawer = true)}
				aria-label={name ? `${name}: the brand so far` : 'The brand so far'}
			>
				<BrandMark
					logo={barLogo}
					alone={readLogo !== null}
					{name}
					{onDark}
					{onLight}
					dark={darkGround(look.colors[mode].background)}
					grounds={{ light: look.colors.light.background, dark: look.colors.dark.background }}
					picked={framed}
					bind:wordmark
				/>
				{#if !wordmark}<span class="heading min-w-0 truncate text-base leading-tight" lang={draft?.language}>{name ?? 'New brand'}</span>{/if}
			</button>

			{#if busyText}
				<!-- While something runs, the bar says what and for how long (adopting takes up to a minute). -->
				<div class="ms-1 inline-flex min-w-0 items-center gap-2 rounded-full border bg-card px-2.5 py-1 text-xs text-card-foreground shadow-xs sm:ms-2">
					<LoaderCircle class="size-3.5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
					<span class="truncate max-sm:sr-only" role="status">{busyText}…</span>
					{#if elapsed}<span class="shrink-0 text-muted-foreground tabular-nums" aria-hidden="true">{elapsed}</span>{/if}
				</div>
			{:else if draft}
				<!-- Where the brand stands, in one label: draft or signed off, and how complete. -->
				<div
					class="ms-1 flex shrink-0 items-center gap-2 sm:ms-2"
					role="progressbar"
					aria-label={draft.published ? 'Signed off, complete' : 'Draft, complete'}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={studio.state.completeness}
				>
					<span class="hidden h-1.5 w-28 overflow-hidden rounded-full bg-muted md:block">
						<span class="block h-full rounded-full bg-primary transition-all" style:width="{studio.state.completeness}%"></span>
					</span>
					<span class="text-xs text-muted-foreground tabular-nums">{draft.published ? 'Signed off' : 'Draft'} · {studio.state.completeness}%</span>
				</div>
			{/if}

			<div class="ms-auto flex shrink-0 items-center gap-1">
				<!-- The same work one question at a time (`/guide`). -->
				<a href={at('/guide')} class="inline-flex h-9 items-center rounded-md px-2.5 text-sm transition-colors hover:bg-accent max-md:hidden">Guided view</a>
				<button
					type="button"
					class="inline-flex size-9 items-center justify-center rounded-md transition-colors hover:bg-accent"
					aria-label={mode === 'dark' ? 'Switch to light' : 'Switch to dark'}
					title={mode === 'dark' ? 'Light' : 'Dark'}
					onclick={() => (picked = mode === 'dark' ? 'light' : 'dark')}
				>
					{#if mode === 'dark'}<Sun class="size-4" aria-hidden="true" />{:else}<Moon class="size-4" aria-hidden="true" />{/if}
				</button>
				<button
					type="button"
					class="inline-flex h-9 items-center gap-2 rounded-md px-2.5 text-sm transition-colors hover:bg-accent"
					onclick={() => (drawer = true)}
					aria-haspopup="dialog"
				>
					<PanelRight class="size-4" aria-hidden="true" />
					<span class="max-sm:sr-only">Brand so far</span>
				</button>
			</div>
		</div>

		<!-- On phones and tablets: where you are, and the gates to move between. -->
		{#if gateCount}
			<div class="flex items-center gap-2 border-t px-3 py-1.5 lg:hidden">
				<button
					type="button"
					class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium tabular-nums transition-colors hover:bg-accent"
					aria-label={active ? `Gate ${active.index + 1} of ${gateCount}: show all gates` : 'Show all gates'}
					onclick={() => (gatesOpen = true)}
				>
					{active ? `${active.index + 1}/${gateCount}` : 'Gates'}
					<ChevronDown class="size-3.5" aria-hidden="true" />
				</button>
				<GateStrip {studio} {entries} />
			</div>
		{/if}

		<!-- The brand colour as a band under the bar (it hangs below, so the bar keeps its height); it pulses while something runs. -->
		<span
			class={['absolute inset-x-0 top-full h-1 bg-primary transition-colors', studio.isBusy() && 'animate-pulse motion-reduce:animate-none']}
			aria-hidden="true"
		></span>
	</header>

	<div class="flex min-h-0 flex-1">
		<aside
			class="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-72 shrink-0 flex-col overflow-y-auto border-e bg-background p-3 transition-colors lg:flex"
			aria-label="Gates"
		>
			<Stepper {studio} {entries} {loose} />
		</aside>

		<main id="studio-main" class="min-w-0 flex-1 px-4 pt-4 pb-24 sm:px-6 sm:pt-6" tabindex="-1">
			<div class="mx-auto grid max-w-5xl gap-4">
				<!-- One heading of the first level per view, for a screen reader; the panels' own titles follow at the second. -->
				<h1 class="sr-only"><span lang={draft?.language}>{name ?? 'New brand'}</span> studio: {VIEW_NAMES[studio.view]}</h1>
				<p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
					{#if fromReview && studio.view !== 'review'}
						<button
							type="button"
							class="-ms-2 inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-foreground transition-colors hover:bg-accent"
							onclick={() => studio.go('review')}
						>
							<ArrowLeft class="size-3.5" aria-hidden="true" />Back to the review
						</button>
					{/if}
					<!-- The gate by name only: the panels count their own steps, and two counts side by side confuse. -->
					<!-- Not on the review: its heading and tally line say the same. -->
					{#if studio.view !== 'review'}
						{#if active && active.gate.title !== VIEW_NAMES[studio.view]}<span>{active.gate.title}</span><span aria-hidden="true">·</span>{/if}
						<span class="font-medium text-foreground">{VIEW_NAMES[studio.view]}</span>
						{#if draft}
							<Badge variant={status.tone === 'done' ? 'secondary' : 'outline'}>{status.text}</Badge>
						{/if}
					{/if}
					{#if upNext}
						<!-- The work may move on without this page (the conversation, an MCP client): the way to it stays in sight. -->
						<button
							type="button"
							class="ms-auto inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-foreground transition-colors hover:bg-accent"
							onclick={() => upNext && studio.go(upNext)}
						>
							Next up: {VIEW_NAMES[upNext]}<ArrowRight class="size-3.5" aria-hidden="true" />
						</button>
					{/if}
				</p>
				<Notices {studio} />
				{@render main()}
			</div>
		</main>

		<aside
			bind:this={dock}
			class={[
				'flex-col bg-card text-card-foreground transition-colors',
				overlay
					? 'max-[90rem]:fixed max-[90rem]:inset-y-0 max-[90rem]:right-0 max-[90rem]:z-50 max-[90rem]:flex max-[90rem]:w-full max-[90rem]:shadow-lg sm:max-[90rem]:w-[26rem] sm:max-[90rem]:border-s'
					: 'max-[90rem]:hidden',
				docked ? 'min-[90rem]:sticky min-[90rem]:top-14 min-[90rem]:flex min-[90rem]:h-[calc(100dvh-3.5rem)] min-[90rem]:w-[24rem] min-[90rem]:shrink-0 min-[90rem]:border-s' : 'min-[90rem]:hidden'
			]}
			aria-label="Conversation"
		>
			<div class="flex h-12 shrink-0 items-center gap-2 border-b px-4">
				<p class="heading flex-1 text-sm">Conversation</p>
				<button
					type="button"
					class="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
					aria-label="Close the conversation"
					onclick={closeChat}><X class="size-4" aria-hidden="true" /></button
				>
			</div>
			<div class="min-h-0 flex-1 overflow-y-auto p-3">
				{@render chat()}
			</div>
		</aside>
		{#if overlay}
			<button
				type="button"
				tabindex="-1"
				aria-hidden="true"
				class="fixed inset-0 z-40 cursor-default bg-foreground/30 min-[90rem]:hidden"
				onclick={() => closeChat()}
			></button>
		{/if}
	</div>

	<!-- The one way to the conversation. It fades out while the conversation is open; the breakpoint
	     classes (not `chatShown` alone) keep it from flashing before `wide` is known. -->
	<button
		bind:this={pill}
		type="button"
		class={[
			'fixed right-4 bottom-4 z-30 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90',
			overlay && 'max-[90rem]:pointer-events-none max-[90rem]:translate-y-2 max-[90rem]:opacity-0',
			docked && 'min-[90rem]:pointer-events-none min-[90rem]:translate-y-2 min-[90rem]:opacity-0'
		]}
		inert={chatShown}
		aria-hidden={chatShown}
		onclick={() => openChat()}
	>
		<MessageSquare class="size-4" aria-hidden="true" />
		<span class="max-sm:sr-only">Talk it through</span>
	</button>

	<Sheet bind:open={drawer} title="The brand so far">
		<BrandSoFar {studio} {look} {mode} onpick={() => (drawer = false)} />
	</Sheet>
	<Sheet bind:open={gatesOpen} side="left" title={name ? `${name}: the way through` : 'The way through'} class="lg:hidden">
		<div class="p-3">
			<Stepper {studio} {entries} {loose} onpick={() => (gatesOpen = false)} />
		</div>
	</Sheet>
</Theme>

<style>
	/*
	 * The colours and the radius are registered, so a change of them is a transition instead of a
	 * jump: when a decision lands, the frame glides into the new look at the brand's own pace (three
	 * times its duration, on its curve). Faces and shadows cannot be interpolated and simply switch.
	 */
	@property --background {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --foreground {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --card {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --card-foreground {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --popover {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --popover-foreground {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --primary {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --primary-foreground {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --secondary {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --secondary-foreground {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --muted {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --muted-foreground {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --accent {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --accent-foreground {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --border {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --input {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --ring {
		syntax: '<color>';
		inherits: true;
		initial-value: transparent;
	}
	@property --radius {
		syntax: '<length-percentage>';
		inherits: true;
		initial-value: 0px;
	}

	:global(.studio-frame),
	:global(body.studio-body) {
		transition-property:
			--background, --foreground, --card, --card-foreground, --popover, --popover-foreground, --primary, --primary-foreground,
			--secondary, --secondary-foreground, --muted, --muted-foreground, --accent, --accent-foreground, --border, --input, --ring,
			--radius;
		transition-duration: calc(var(--duration) * 3);
		transition-timing-function: var(--easing);
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.studio-frame),
		:global(body.studio-body) {
			transition: none;
		}
	}
</style>
