<script lang="ts">
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import { STEP_NAMES, copyOf, type Mode } from '#lib/components/brand/kit.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { SINK_SECTIONS, type SinkLogo } from '#lib/components/kit/sink/index.ts';
	import type { ExportEntry } from '#lib/exports.ts';
	import { lookOf, styleOf, themeVars, type Look } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	/**
	 * The kitchen sink: every section of `SINK_SECTIONS` in the brand's look, with a list of
	 * contents that stays in view, a switch that shows each section in light and dark side by side,
	 * and how to get the theme and the components into a project.
	 */
	let { data }: PageProps = $props();

	const draft = $derived(data.draft!);
	const look = $derived(lookOf(data.draft));
	const copy = $derived(copyOf(draft));
	// The chosen logo for the sections, and its version for dark grounds where the logo pack has one.
	// The files that read on a light and on a dark ground (the layout picks them); none on light, the name stands in.
	const sinkLogo = $derived<SinkLogo | null>(
		data.frameLogo.light ? { light: data.frameLogo.light, ...(data.frameLogo.dark ? { dark: data.frameLogo.dark } : {}) } : null
	);
	const query = $derived(data.mode === data.home ? '' : `?mode=${data.mode}`);
	const team = useTeam();

	// ---------- light and dark side by side ----------

	/** Kept in the address (`?sides=both`), so a reload or a shared link shows the same. */
	let both = $state(page.url.searchParams.get('sides') === 'both');
	// The page stays mounted when a link leads to it again (the navigation's "Components", the
	// mode switch): follow the address then, so the switch never says the opposite of the link.
	$effect(() => {
		both = page.url.searchParams.get('sides') === 'both';
	});

	function setBoth(value: boolean) {
		both = value;
		const url = new URL(page.url.href);
		if (value) url.searchParams.set('sides', 'both');
		else url.searchParams.delete('sides');
		// Shallow: the address and its history entry change, nothing loads again.
		void goto(url, { state: page.state, shallow: true, replace: true });
	}

	const MODES: Mode[] = ['light', 'dark'];

	// ---------- the brand on <body>, for what opens there ----------

	/*
	 * Menus, dialogs, popovers and toasts are put at the end of <body>, outside every `Theme`
	 * element. The kit's layout already gives <body> the brand in the page's mode. Side by side,
	 * this page puts the mode of the column the person last touched on it instead, so a menu
	 * opened in the dark column opens dark; what the layout set is put back afterwards.
	 */
	let touched = $state<Mode>();
	const bodyMode = $derived(touched ?? data.mode);

	function bodyVars(look: Look, mode: Mode): Record<string, string> {
		const vars = themeVars(look, mode);
		// As in `Theme`: `none` would take the focus ring down with it in Tailwind's shadow list.
		for (const name of ['--shadow-sm', '--shadow-md', '--shadow-lg']) if (vars[name] === 'none') vars[name] = '0 0 #0000';
		// Buttons in menus, dialogs and sheets take the brand's button radius (see the kit's layout).
		if (look.roundness.buttonRadius) vars['--radius-button'] = look.roundness.buttonRadius;
		return vars;
	}

	$effect(() => {
		if (!both || bodyMode === data.mode) return;
		const body = document.body;
		const vars = bodyVars(look, bodyMode);
		const before = Object.keys(vars).map((name) => [name, body.style.getPropertyValue(name)] as const);
		const wasDark = body.classList.contains('dark');
		const scheme = body.style.colorScheme;
		for (const [name, value] of Object.entries(vars)) body.style.setProperty(name, value);
		body.classList.toggle('dark', bodyMode === 'dark');
		body.style.colorScheme = bodyMode;
		return () => {
			for (const [name, value] of before) {
				if (value) body.style.setProperty(name, value);
				else body.style.removeProperty(name);
			}
			body.classList.toggle('dark', wasDark);
			body.style.colorScheme = scheme;
		};
	});

	// ---------- contents ----------

	const CONTENTS = $derived([
		...SINK_SECTIONS.map((section) => ({ id: section.id, title: section.title })),
		{ id: 'use', title: 'Use it in a project' }
	]);

	let current = $state<string>();

	/*
	 * The section being read is the last one whose top has passed a line a third of the way down
	 * the window; at the very bottom, the last one. This works for sections of any height, where
	 * "the one most in view" jumps around between a tall section and a short one.
	 */
	function follow() {
		const line = innerHeight / 3;
		let found: string | undefined = CONTENTS[0]?.id;
		for (const { id } of CONTENTS) {
			const element = document.getElementById(id);
			if (element && element.getBoundingClientRect().top <= line) found = id;
		}
		if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) found = CONTENTS.at(-1)?.id;
		current = found;
	}

	// On narrow screens the contents are a strip that scrolls sideways: keep the current entry in it.
	let strip = $state<HTMLOListElement>();
	$effect(() => {
		const link = current && strip?.querySelector<HTMLElement>(`a[href="#${CSS.escape(current)}"]`);
		if (!strip || !link || strip.scrollWidth <= strip.clientWidth) return;
		const left = link.offsetLeft - strip.offsetLeft;
		if (left < strip.scrollLeft || left + link.offsetWidth > strip.scrollLeft + strip.clientWidth)
			strip.scrollTo({ left: left - 16, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
	});

	let frame = 0;
	const onScroll = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(follow);
	};

	// ---------- getting it into a project ----------

	// The server knows its address only as the request reached it; behind a proxy that can be the
	// wrong scheme. Once the page runs, the address bar is the better source.
	let seen = $state<string>();
	const origin = $derived(seen ?? data.origin);
	onMount(() => {
		seen = location.origin;
		follow();
		return () => cancelAnimationFrame(frame);
	});

	const absolute = (entry: ExportEntry) => `${origin}${at(entry.href)}`;
	const installOf = (entry: ExportEntry) => entry.install?.replaceAll('{url}', absolute(entry));

	const theme = $derived(data.exports.find((entry) => entry.file === 'theme.json'));
	const themeCss = $derived(data.exports.find((entry) => entry.file === 'theme.css'));

	/**
	 * The shadcn components the sections show, by shadcn's own names (its toast is `sonner`), as
	 * one command that adds them to a project: basics, forms, overlays, navigation, data.
	 */
	const COMPONENTS = [
		'button badge card input label separator dropdown-menu',
		'checkbox radio-group switch select textarea slider toggle toggle-group',
		'dialog alert-dialog sheet popover tooltip hover-card sonner',
		'tabs accordion breadcrumb pagination menubar collapsible',
		'table avatar progress skeleton alert scroll-area chart'
	].join(' ');

	type Framework = {
		id: string;
		name: string;
		what: string;
		match: (file: string) => boolean;
		/** The command that adds one item of its registry, when the export does not name one. */
		cli?: string;
	};

	const FRAMEWORKS: Framework[] = [
		{
			id: 'react',
			name: 'React',
			what: 'A shadcn/ui registry: add one block at a time with the shadcn CLI, or take everything as plain files.',
			match: (file) => file.startsWith('r/') || file === 'react.zip',
			cli: 'npx shadcn@latest add'
		},
		{
			id: 'svelte',
			name: 'Svelte',
			what: 'The same blocks and the logo for shadcn-svelte.',
			match: (file) => file.startsWith('svelte/'),
			cli: 'npx shadcn-svelte@latest add'
		},
		{
			id: 'vue',
			name: 'Vue',
			what: 'The same blocks and the logo for shadcn-vue.',
			match: (file) => file.startsWith('vue/'),
			cli: 'npx shadcn-vue@latest add'
		},
		{
			id: 'html',
			name: 'Plain HTML and CSS',
			what: 'No framework: a stylesheet with the tokens and classes for buttons, cards, inputs and badges, and the logo as a custom element.',
			match: (file) => ['brand.css', 'components.html', 'brand-logo.js'].includes(file)
		}
	];

	/** A registry item a CLI can add: not the index, preferably the whole kitchen sink. */
	const installable = (entries: ExportEntry[]) => {
		const items = entries.filter((entry) => entry.file.endsWith('.json') && !entry.file.endsWith('registry.json'));
		return items.find((entry) => entry.file.includes('kitchen-sink')) ?? items[0];
	};

	const frameworks = $derived(
		FRAMEWORKS.map((framework) => {
			const entries = data.exports.filter((entry) => framework.match(entry.file));
			const ready = entries.filter((entry) => !entry.unavailable);
			const item = installable(ready);
			// The item's own install text first (a React item's names what it needs), then the CLI with its address.
			const named = item?.install ? item : ready.find((entry) => entry.install);
			const command = item?.install
				? installOf(item)
				: item && framework.cli
					? `${framework.cli} ${absolute(item)}`
					: named
						? installOf(named)
						: undefined;
			return { ...framework, entries, ready, command, reason: entries.find((entry) => entry.unavailable)?.unavailable };
		})
	);

	const SHOWN = 5;

	/** What is still shadcn's default, so a reader knows why a part looks plain. */
	const undecided = $derived(
		(['fonts', 'colors', 'roundness', 'surface', 'motion'] as const).filter((step) => draft.chosen[step] === undefined)
	);
	const list = (words: string[]) =>
		words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
</script>

<svelte:window onscroll={onScroll} onresize={onScroll} />

{#if !data.draft}
	<PageHeader eyebrow="Build" title="Components" lead="Every interface component in the brand’s look: the kitchen sink." />
	<Missing title="No brand has been started yet." view="start" tool="start_brand">This page fills in as the brand is decided.</Missing>
{:else}
{#snippet command(text: string, what: string)}
	<div class="flex max-w-full items-center gap-1 rounded-md border border-border bg-card py-1 ps-3 pe-1 text-card-foreground">
		<code class="min-w-0 flex-1 overflow-x-auto py-1 font-mono text-xs whitespace-nowrap">{text}</code>
		<CopyButton {text} label="Copy" class="shrink-0" />
		<span class="sr-only">{what}</span>
	</div>
{/snippet}

<PageHeader
	eyebrow="Build"
	title="Components"
	lead="Every interface component in the look of {draft.name}, with every variant and state. What is shown here is what the theme does to a real project."
>
	{#snippet actions()}
		<div class="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="How to show the sections">
			{#each [{ value: false, label: data.mode === 'dark' ? 'Dark' : 'Light' }, { value: true, label: 'Light and dark' }] as option (option.label)}
				<button
					type="button"
					aria-pressed={both === option.value}
					onclick={() => setBoth(option.value)}
					class={[
						'inline-flex h-7 items-center rounded-sm px-2.5 text-xs font-medium transition-colors',
						both === option.value ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
					]}>{option.label}</button
				>
			{/each}
		</div>
	{/snippet}
</PageHeader>

{#if undecided.length}
	<p class="mb-8 max-w-2xl rounded-lg border border-border bg-muted px-4 py-3 text-sm text-muted-foreground">
		{list(undecided.map((step, i) => (i ? STEP_NAMES[step].toLowerCase() : STEP_NAMES[step])))}
		{undecided.length === 1 ? 'is' : 'are'} not decided yet, so {undecided.length === 1 ? 'that part' : 'those parts'} of the look
		{undecided.length === 1 ? 'is' : 'are'} still shadcn's neutral default.
		{#if team()}<a class="font-medium text-foreground underline underline-offset-4" href={at('/studio')}>Decide in the studio</a>{/if}
	</p>
{/if}

<div class="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_11rem] xl:gap-10">
	<!-- Contents: an upright list beside the sections on wide screens, a strip above them otherwise. -->
	<nav
		aria-label="Sections on this page"
		class="no-print sticky top-[var(--kit-sticky-top,0px)] z-10 -mx-4 border-b border-border bg-background/90 px-4 py-2 backdrop-blur-md xl:order-2 xl:mx-0 xl:self-start xl:border-0 xl:bg-transparent xl:px-0 xl:py-0 xl:backdrop-blur-none xl:top-[calc(var(--kit-sticky-top,0px)+1.5rem)]"
	>
		<p class="eyebrow mb-2 hidden text-muted-foreground xl:block">On this page</p>
		<ol bind:this={strip} class="flex gap-1 overflow-x-auto text-sm xl:grid xl:overflow-visible xl:border-s xl:border-border">
			{#each CONTENTS as entry (entry.id)}
				<li class="shrink-0">
					<a
						href="#{entry.id}"
						aria-current={current === entry.id ? 'location' : undefined}
						class={[
							'block rounded-md px-2.5 py-1 whitespace-nowrap transition-colors xl:-ms-px xl:rounded-none xl:border-s-2 xl:px-3',
							current === entry.id
								? 'bg-accent text-accent-foreground xl:border-primary xl:bg-transparent xl:text-foreground'
								: 'text-muted-foreground hover:text-foreground xl:border-transparent'
						]}>{entry.title}</a
					>
				</li>
			{/each}
		</ol>
	</nav>

	<!-- A long one-word name (German has them) breaks in titles rather than pushing the page sideways. -->
	<div class="@container min-w-0 [&_:is(h2,h3,h4,[data-slot=card-title],[data-slot=card-description],[data-slot=dialog-title],[data-slot=alert-title])]:wrap-anywhere">
		{#each SINK_SECTIONS as section (section.id)}
			{@const Sink = section.component}
			<Section id={section.id} title={section.title}>
				{#if both}
					<div class="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
						{#each MODES as mode (mode)}
							<Theme
								{look}
								{mode}
								class="grid min-w-0 grid-cols-1 content-start gap-4 rounded-xl border border-border p-4 sm:p-5"
								onpointerdowncapture={() => (touched = mode)}
								onfocusin={() => (touched = mode)}
							>
								<p class="eyebrow text-muted-foreground">{mode === 'light' ? 'Light' : 'Dark'}</p>
								<Sink name={draft.name} {copy} {draft} logo={sinkLogo} />
							</Theme>
						{/each}
					</div>
				{:else}
					<Sink name={draft.name} {copy} {draft} logo={sinkLogo} />
				{/if}
			</Section>
		{:else}
			<p class="mb-14 text-muted-foreground">No components are on this server yet.</p>
		{/each}

		<Section
			id="use"
			title="Use it in a project"
			note="The theme turns any shadcn/ui project into {draft.name}. The components then follow it, whatever framework they are in."
		>
			<div class="grid grid-cols-1 gap-8">
				<div class="grid max-w-3xl grid-cols-1 gap-3">
					<h3 class="heading text-lg">1. Install the theme</h3>
					{#if theme && !theme.unavailable && installOf(theme)}
						<p class="text-sm text-muted-foreground">Run this in a shadcn/ui project. It sets the colours in light and dark, the radius, the fonts, the shadows and the speed.</p>
						{@render command(installOf(theme)!, 'The command that installs the theme')}
						{#if themeCss && !themeCss.unavailable}
							<p class="text-sm text-muted-foreground">
								Without the CLI: paste <a class="font-medium text-foreground underline underline-offset-4" href={at(themeCss.href)} data-sveltekit-reload>theme.css</a>
								into the project's global stylesheet.
							</p>
						{/if}
					{:else}
						<p class="text-sm text-muted-foreground">{theme?.unavailable ?? 'The theme cannot be downloaded from this server yet.'}</p>
					{/if}
				</div>

				<div class="grid max-w-3xl grid-cols-1 gap-3">
					<h3 class="heading text-lg">2. Add the components on this page</h3>
					<p class="text-sm text-muted-foreground">They are shadcn's own; the theme is what makes them look like this.</p>
					{@render command(`npx shadcn@latest add ${COMPONENTS}`, 'The command that adds the components to a React project')}
					{@render command(`npx shadcn-svelte@latest add ${COMPONENTS}`, 'The command that adds the components to a Svelte project')}
				</div>

				<div class="grid grid-cols-1 gap-3">
					<h3 class="heading text-lg">3. Or take the brand's own blocks</h3>
					<div class="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
						{#each frameworks as framework (framework.id)}
							<div class="grid min-w-0 grid-cols-1 content-start gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground">
								<div>
									<p class="heading">{framework.name}</p>
									<p class="mt-1 text-sm text-muted-foreground">{framework.what}</p>
								</div>
								{#if framework.ready.length}
									{#if framework.command}{@render command(framework.command, `The command that adds it to a ${framework.name} project`)}{/if}
									<ul class="grid gap-1 text-sm">
										{#each framework.ready.slice(0, SHOWN) as entry (entry.file)}
											<li class="flex min-w-0 items-baseline gap-2">
												<a
													class="truncate font-mono text-xs underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
													href={at(entry.href)}
													data-sveltekit-reload>{entry.file}</a
												>
											</li>
										{/each}
									</ul>
									{#if framework.ready.length > SHOWN}
										<a class="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" href={at(`/kit/downloads${query}`)}
											>And {framework.ready.length - SHOWN} more on Downloads</a
										>
									{/if}
								{:else if framework.reason}
									<p class="text-sm text-muted-foreground">Not available yet: {framework.reason}</p>
								{:else}
									<p class="text-sm text-muted-foreground">
										This server does not offer it yet. <a class="underline underline-offset-4 hover:text-foreground" href={at(`/kit/downloads${query}`)}>See what can be downloaded.</a>
									</p>
								{/if}
							</div>
						{/each}
					</div>
				</div>
			</div>
		</Section>
	</div>
</div>
{/if}
