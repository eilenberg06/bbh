<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Menu from '@lucide/svelte/icons/menu';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Moon from '@lucide/svelte/icons/moon';
	import PanelRight from '@lucide/svelte/icons/panel-right';
	import Sun from '@lucide/svelte/icons/sun';
	import X from '@lucide/svelte/icons/x';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { lookOf } from '#lib/theme.ts';
	import BrandMark from './shell/BrandMark.svelte';
	import BrandSoFar from './shell/BrandSoFar.svelte';
	import Notices from './shell/Notices.svelte';
	import Sheet from './shell/Sheet.svelte';
	import Stepper from './shell/Stepper.svelte';
	import { bodyVars, fileFaces, gateEntries, gateOfView, googleFontsHref, looseViews, viewStatus } from './shell/frame.ts';

	/**
	 * The studio's frame: the brand's name, mark and completeness in the bar, the gates as a stepper
	 * with the views inside each, the open panel, the conversation as a dock that can be closed,
	 * errors and notices, and a drawer with the brand so far.
	 *
	 * The whole frame wears the look the brand has so far and changes with every decision: the
	 * colours and the corners glide to the new values (the variables are registered below so they
	 * can be animated), the faces are loaded as soon as they are chosen. Before anything is decided
	 * it is shadcn's neutral look. `<body>` gets the same variables, so a menu or dialog that opens
	 * there is in the brand too.
	 */
	let { studio, main, chat }: { studio: Studio; main: Snippet; chat: Snippet } = $props();

	const look = $derived(lookOf(studio.state.draft));
	const draft = $derived(studio.state.draft);
	const fontsHref = $derived(googleFontsHref(look));
	const entries = $derived(gateEntries(studio.state));
	const loose = $derived(looseViews(entries));
	const active = $derived(gateOfView(entries, studio.view));
	const status = $derived(viewStatus(studio.state, studio.view));

	// ---------- light and dark ----------

	/** In the address (`?mode=dark`), so a reload or a shared link keeps it. */
	let mode = $state<'light' | 'dark'>(page.url.searchParams.get('mode') === 'dark' ? 'dark' : 'light');

	// ---------- drawers and the dock ----------

	let drawer = $state(false);
	let gatesOpen = $state(false);
	/** On wide screens the conversation sits beside the panel; this says whether it is open there. */
	let docked = $state(untrack(() => studio.state.agent));
	/** On narrower screens it slides in over the panel. */
	let overlay = $state(false);
	let wide = $state(false);
	const DOCK_KEY = 'studio.dock';

	onMount(() => {
		try {
			const kept = localStorage.getItem(DOCK_KEY);
			if (kept !== null) docked = kept === 'open';
		} catch {
			// No storage (a private window): the default stands.
		}
		const query = matchMedia('(min-width: 80rem)');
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

	function toggleChat() {
		if (wide) setDocked(!docked);
		else overlay = !overlay;
	}

	function closeChat() {
		if (wide) setDocked(false);
		else overlay = false;
	}

	/* Over the panel, the conversation takes the keyboard while it is open and gives it back after. */
	let dock = $state<HTMLElement>();
	$effect(() => {
		if (!overlay || !dock) return;
		const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		(dock.querySelector<HTMLElement>('textarea, input') ?? dock.querySelector<HTMLElement>('button'))?.focus();
		return () => {
			if (before?.isConnected && (document.activeElement === document.body || dock?.contains(document.activeElement))) before.focus();
		};
	});

	// ---------- the address follows the view and the mode ----------

	$effect(() => {
		const url = new URL(location.href);
		url.searchParams.set('view', studio.view);
		if (mode === 'dark') url.searchParams.set('mode', 'dark');
		else url.searchParams.delete('mode');
		if (url.href === location.href) return;
		try {
			replaceState(url, untrack(() => page.state));
		} catch {
			// Before the router has started; the next change writes it.
		}
	});

	// ---------- the look outside the frame ----------

	$effect(() => {
		const body = document.body;
		const root = document.documentElement;
		const vars = bodyVars(look, mode);
		const before = Object.keys(vars).map((name) => [name, body.style.getPropertyValue(name)] as const);
		const wasDark = body.classList.contains('dark');
		const scheme = root.style.colorScheme;
		for (const [name, value] of Object.entries(vars)) body.style.setProperty(name, value);
		body.classList.toggle('dark', mode === 'dark');
		body.classList.add('studio-body');
		root.style.colorScheme = mode;
		return () => {
			for (const [name, value] of before) {
				if (value) body.style.setProperty(name, value);
				else body.style.removeProperty(name);
			}
			body.classList.toggle('dark', wasDark);
			body.classList.remove('studio-body');
			root.style.colorScheme = scheme;
		};
	});

	/* Faces the brand brought as files, registered through the `FontFace` API as they appear. */
	const registered = new Set<string>();
	$effect(() => {
		for (const face of fileFaces(look)) {
			const key = `${face.family}|${face.url}|${face.weight}|${face.style}`;
			if (registered.has(key)) continue;
			registered.add(key);
			try {
				const font = new FontFace(face.family, `url(${JSON.stringify(face.url)})`, { weight: face.weight, style: face.style });
				document.fonts.add(font);
				font.load().catch(() => {
					// A file that does not load leaves the fallback in the stack; nothing to tell the person here.
				});
			} catch {
				// A weight or style the browser does not understand: skip this file.
			}
		}
	});

	const gateCount = $derived(entries.length);

	/* On narrow screens the views of a gate are a strip that scrolls sideways: keep the open one in it. */
	let strip = $state<HTMLElement>();
	$effect(() => {
		// Again whenever another view opens.
		void studio.view;
		const button = strip?.querySelector<HTMLElement>('[aria-current="page"]');
		if (!strip || !button || strip.scrollWidth <= strip.clientWidth) return;
		const left = button.offsetLeft - strip.offsetLeft;
		if (left < strip.scrollLeft || left + button.offsetWidth > strip.scrollLeft + strip.clientWidth)
			strip.scrollTo({ left: left - 16, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
	});
</script>

<svelte:head>
	<title>{draft ? `${draft.name} · Studio` : 'Studio'}</title>
	{#if fontsHref}
		<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
		<link rel="stylesheet" href={fontsHref} />
	{/if}
</svelte:head>

<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape' && overlay && !drawer && !gatesOpen) overlay = false;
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
				aria-label={draft ? `${draft.name}: the brand so far` : 'The brand so far'}
			>
				<BrandMark logo={studio.state.logo} name={draft?.name} />
				<span class="grid min-w-0">
					<span class="heading truncate text-base leading-tight">{draft?.name ?? 'New brand'}</span>
					<span class="truncate text-xs text-muted-foreground"
						>{draft ? (draft.published ? 'Published' : 'Draft') : 'Not started'} · Studio</span
					>
				</span>
			</button>

			{#if draft}
				<div
					class="ms-2 hidden items-center gap-2 md:flex"
					role="progressbar"
					aria-label="Complete"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={studio.state.completeness}
				>
					<span class="h-1.5 w-28 overflow-hidden rounded-full bg-muted">
						<span class="block h-full rounded-full bg-primary transition-all" style:width="{studio.state.completeness}%"></span>
					</span>
					<span class="text-xs text-muted-foreground tabular-nums">{studio.state.completeness}% complete</span>
				</div>
			{/if}

			<div class="ms-auto flex shrink-0 items-center gap-1">
				<button
					type="button"
					class="inline-flex size-9 items-center justify-center rounded-md transition-colors hover:bg-accent"
					aria-label={mode === 'dark' ? 'Switch to light' : 'Switch to dark'}
					title={mode === 'dark' ? 'Light' : 'Dark'}
					onclick={() => (mode = mode === 'dark' ? 'light' : 'dark')}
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
				<button
					type="button"
					class={[
						'inline-flex h-9 items-center gap-2 rounded-md px-2.5 text-sm transition-colors',
						chatShown ? 'bg-secondary text-secondary-foreground' : 'hover:bg-accent'
					]}
					aria-pressed={chatShown}
					onclick={toggleChat}
				>
					<MessageSquare class="size-4" aria-hidden="true" />
					<span class="max-sm:sr-only">Conversation</span>
				</button>
			</div>
		</div>

		<!-- On phones and tablets: where you are, and the views of this gate to move between. -->
		{#if active}
			<div class="flex items-center gap-2 border-t px-3 py-1.5 lg:hidden">
				<button
					type="button"
					class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors hover:bg-accent"
					onclick={() => (gatesOpen = true)}
				>
					{active.index + 1}/{gateCount} {active.gate.title}
					<ChevronDown class="size-3.5" aria-hidden="true" />
				</button>
				<div bind:this={strip} class="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
					{#each active.views as view (view)}
						<button
							type="button"
							class={[
								'shrink-0 rounded-md px-2.5 py-1 text-xs transition-colors',
								studio.view === view ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
							]}
							aria-current={studio.view === view ? 'page' : undefined}
							onclick={() => studio.go(view)}>{VIEW_NAMES[view]}</button
						>
					{/each}
				</div>
			</div>
		{/if}

		{#if studio.isBusy()}
			<span class="absolute inset-x-0 -bottom-px h-0.5 animate-pulse bg-primary" aria-hidden="true"></span>
			<span class="sr-only" role="status">Working…</span>
		{/if}
	</header>

	<div class="flex min-h-0 flex-1">
		<aside
			class="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-72 shrink-0 flex-col overflow-y-auto border-e bg-background p-3 transition-colors lg:flex"
			aria-label="Gates"
		>
			<Stepper {studio} {entries} {loose} />
			{#if !draft}
				<p class="mt-4 px-2.5 text-xs text-muted-foreground">
					Bring what the brand already has, or start from an idea. The studio takes on the brand's look with every decision.
				</p>
			{/if}
		</aside>

		<main id="studio-main" class="min-w-0 flex-1 px-4 pt-4 pb-24 sm:px-6 sm:pt-6" tabindex="-1">
			<div class="mx-auto grid max-w-5xl gap-4">
				<p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
					{#if active}<span>Gate {active.index + 1} of {gateCount}: {active.gate.title}</span><span aria-hidden="true">·</span>{/if}
					<span class="font-medium text-foreground">{VIEW_NAMES[studio.view]}</span>
					{#if draft}
						<Badge variant={status.tone === 'done' ? 'secondary' : 'outline'}>{status.text}</Badge>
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
					? 'max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-50 max-xl:flex max-xl:w-full max-xl:shadow-lg sm:max-xl:w-[26rem] sm:max-xl:border-s'
					: 'max-xl:hidden',
				docked ? 'xl:sticky xl:top-14 xl:flex xl:h-[calc(100dvh-3.5rem)] xl:w-[24rem] xl:shrink-0 xl:border-s' : 'xl:hidden'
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
				class="fixed inset-0 z-40 cursor-default bg-foreground/30 xl:hidden"
				onclick={() => (overlay = false)}
			></button>
		{/if}
	</div>

	<!-- The way back to the conversation while it is closed. -->
	<button
		type="button"
		class={[
			'fixed right-4 bottom-4 z-30 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition-colors hover:bg-primary/90',
			overlay && 'max-xl:hidden',
			docked && 'xl:hidden'
		]}
		onclick={toggleChat}
	>
		<MessageSquare class="size-4" aria-hidden="true" />
		<span class="max-sm:sr-only">Talk it through</span>
	</button>

	<Sheet bind:open={drawer} title="The brand so far">
		<BrandSoFar {studio} {look} {mode} onpick={() => (drawer = false)} />
	</Sheet>
	<Sheet bind:open={gatesOpen} side="left" title={draft ? `${draft.name}: the way through` : 'The way through'} class="lg:hidden">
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
