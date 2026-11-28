<script lang="ts" module>
	export const section = { id: 'navigation', title: 'Navigation', order: 40 };
</script>

<script lang="ts">
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Slash from '@lucide/svelte/icons/slash';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { TOKENS, type Draft } from '#lib/brand.ts';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import { KIT_PAGES } from '#lib/kit.ts';
	import * as Accordion from '#lib/components/ui/accordion/index.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import * as Breadcrumb from '#lib/components/ui/breadcrumb/index.ts';
	import { Button, buttonVariants } from '#lib/components/ui/button/index.ts';
	import * as Collapsible from '#lib/components/ui/collapsible/index.ts';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';
	import * as Menubar from '#lib/components/ui/menubar/index.ts';
	import * as Pagination from '#lib/components/ui/pagination/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import * as Tabs from '#lib/components/ui/tabs/index.ts';
	import { cn } from '#lib/utils.ts';

	/**
	 * The kitchen sink's navigation: tabs (a bar, a row of words, upright), accordion, collapsible,
	 * breadcrumb, pagination and menubar, each live and holding the brand's own material (its
	 * values, voice and strategy, the kit's pages, the theme's colour roles), then every state of
	 * each as a still picture. A brand just started has little of that material yet; each place
	 * then says what is missing and where it is decided. Laid out with container queries, so it
	 * works as wide as the page and as half of it; every id comes from `$props.id()`.
	 */
	let { name, copy }: { name: string; copy: Copy } = $props();
	const uid = $props.id();

	/*
	 * The section's props are the brand's name and words. The rest of its material comes from the
	 * kit's layout data, where the page provides it; anywhere else the section manages with less.
	 */
	const draft = $derived((page.data as { draft?: Draft | null }).draft ?? undefined);
	const strategy = $derived(draft?.strategy ?? {});
	const values = $derived(draft?.chosen.values ?? []);
	const candidates = $derived(values.length ? [] : (draft?.candidates ?? []));
	const voice = $derived(draft?.chosen.voice);
	const imagery = $derived(draft?.chosen.imagery);
	const personality = $derived(strategy.personality ?? []);
	const idea = $derived(draft?.idea || copy.body || copy.headline);

	const studio = $derived(at('/studio'));
	const team = useTeam();

	// ---------- tabs ----------

	let about = $state('values');
	// Imagery cannot be chosen while it is not decided; leave its tab if it was chosen before.
	$effect(() => {
		if (about === 'imagery' && !imagery) about = 'values';
	});

	const SECTIONS = [
		{ id: 'purpose', title: 'Purpose', what: 'Why it exists' },
		{ id: 'mission', title: 'Mission', what: 'What it does, for whom' },
		{ id: 'vision', title: 'Vision', what: 'Where it is going' },
		{ id: 'audience', title: 'Audience', what: 'Who it is for' },
		{ id: 'positioning', title: 'Positioning', what: 'Where it stands' }
	] as const;
	const filled = $derived(SECTIONS.filter((part) => strategy[part.id]?.trim()));
	const competitors = $derived(strategy.competitors ?? []);
	let part = $state('');
	// The first section there is, and again whenever the chosen one is no longer there.
	$effect(() => {
		const ids = [...filled.map((entry) => entry.id as string), ...(competitors.length ? ['competitors'] : [])];
		if (!ids.includes(part)) part = ids[0] ?? 'idea';
	});

	let words = $state('headline');

	// ---------- accordion ----------

	const QUESTIONS = $derived(
		[
			{ id: 'what', question: `What is ${name}?`, answer: idea },
			{ id: 'who', question: 'Who is it for?', answer: strategy.audience },
			{ id: 'different', question: `What makes ${name} different?`, answer: strategy.positioning },
			{
				id: 'values',
				question: `What does ${name} stand for?`,
				answer: values.length ? `${values.map((value) => value.value).join(', ')}.` : undefined
			}
		].filter((entry): entry is { id: string; question: string; answer: string } => !!entry.answer?.trim())
	);
	let question = $state('what');

	/** The kit's pages about the brand, each open once its part is decided. */
	const BRAND_PAGES = $derived(
		KIT_PAGES.filter((entry) => entry.group === 'Brand').map((entry) => {
			const ready: Record<string, boolean> = {
				story: !!strategy.purpose,
				logos: draft?.chosen.logo !== undefined,
				colors: !!draft?.chosen.colors,
				typography: !!draft?.chosen.fonts,
				voice: !!voice,
				imagery: !!imagery,
				motion: !!draft?.chosen.motion
			};
			return { ...entry, ready: ready[entry.id] ?? true };
		})
	);
	let opened = $state<string[]>(['story']);
	// A page that is not decided cannot be opened; it does not stay open from before either.
	$effect(() => {
		const open = opened.filter((id) => BRAND_PAGES.find((entry) => entry.id === id)?.ready);
		if (open.length !== opened.length) opened = open;
	});

	// ---------- collapsible ----------

	let allPages = $state(false);
	const FIRST = 3;

	// ---------- breadcrumb ----------

	const brandPages = KIT_PAGES.filter((entry) => entry.group === 'Brand');

	// ---------- pagination ----------

	const PER_PAGE = 6;
	let rolesPage = $state(1);
	const roles = $derived(TOKENS.slice((rolesPage - 1) * PER_PAGE, rolesPage * PER_PAGE));
	const rolesFrom = $derived((rolesPage - 1) * PER_PAGE + 1);
	const rolesTo = $derived(Math.min(rolesPage * PER_PAGE, TOKENS.length));
	/** What a role is for, in a few words, so the list says more than names. */
	const ROLE_NOTES: Record<string, string> = {
		background: 'The page',
		foreground: 'Text on the page',
		card: 'Cards and panels',
		'card-foreground': 'Text on cards',
		popover: 'Menus and popovers',
		'popover-foreground': 'Text in menus',
		primary: 'The brand colour: main buttons, links',
		'primary-foreground': 'Text on the brand colour',
		secondary: 'Quieter buttons',
		'secondary-foreground': 'Text on quieter buttons',
		muted: 'Quiet backgrounds',
		'muted-foreground': 'Secondary text',
		accent: 'Hover and highlighted lines',
		'accent-foreground': 'Text on highlights',
		destructive: 'Errors and deleting',
		border: 'Lines and dividers',
		input: 'Borders of fields',
		ring: 'The focus ring',
		'chart-1': 'First chart colour',
		'chart-2': 'Second chart colour',
		'chart-3': 'Third chart colour',
		'chart-4': 'Fourth chart colour',
		'chart-5': 'Fifth chart colour'
	};

	let longPage = $state(7);
	const LONG = 200;

	// ---------- menubar ----------

	type Size = 'small' | 'regular' | 'large';
	type Align = 'start' | 'center' | 'end';
	const SIZES: { value: Size; label: string }[] = [
		{ value: 'small', label: 'Small' },
		{ value: 'regular', label: 'Regular' },
		{ value: 'large', label: 'Large' }
	];
	const ALIGNS: { value: Align; label: string }[] = [
		{ value: 'start', label: 'To the start' },
		{ value: 'center', label: 'Centred' },
		{ value: 'end', label: 'To the end' }
	];
	let grid = $state(false);
	let showButton = $state(true);
	let size = $state<Size>('regular');
	let align = $state<Align>('start');
	let said = $state('');

	function resize(step: number) {
		const index = SIZES.findIndex((entry) => entry.value === size);
		size = SIZES[Math.max(0, Math.min(SIZES.length - 1, index + step))].value;
	}

	function reset() {
		grid = false;
		showButton = true;
		size = 'regular';
		align = 'start';
		said = 'The preview is back as it was.';
	}

	async function copyText(what: string, text: string) {
		try {
			await navigator.clipboard.writeText(text);
			said = `Copied the ${what}.`;
		} catch {
			said = `The ${what} could not be copied; select it in the preview and copy it by hand.`;
		}
	}

	/*
	 * The keys the View menu shows. They work while the focus is in the bar or in the open View
	 * menu, and nowhere else: a kit page must not take letters away from the rest of the page.
	 * In the menu they come before its type-to-jump, which would otherwise take G to "Grid".
	 */
	function viewKeys(event: KeyboardEvent) {
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.key === 'g' || event.key === 'G') grid = !grid;
		else if (event.key === 'b' || event.key === 'B') showButton = !showButton;
		else if (event.key === '+' || event.key === '=') resize(1);
		else if (event.key === '-') resize(-1);
		else return;
		event.preventDefault();
		event.stopPropagation();
	}

	const HEADLINE_SIZE: Record<Size, string> = { small: 'text-lg', regular: 'text-2xl', large: 'text-4xl' };

	// ---------- pictures of a state ----------

	/*
	 * A picture of a state cannot be hovered or focused, so these are the classes each control
	 * takes on in that state (the same as its own `hover:` and `focus-visible:` rules), put on
	 * directly. The live controls above are the real thing to try.
	 */
	const FOCUS = 'ring-[3px] ring-ring/50';
	type Cell = { class?: string; state?: string };
	const STATES = ['Rest', 'Hover', 'Focus', 'Chosen or open', 'Disabled'];
	const TAB_CELLS: Cell[] = [{}, { class: 'text-foreground' }, { class: FOCUS }, { state: 'active' }, { class: 'opacity-50' }];
	const ACCORDION_CELLS: Cell[] = [{}, { class: 'underline' }, { class: FOCUS }, { state: 'open' }, { class: 'opacity-50' }];
</script>

{#snippet label(text: string)}
	<p class="eyebrow text-muted-foreground">{text}</p>
{/snippet}

{#snippet heading(title: string, about: string, keys: string)}
	<div>
		<h3 class="heading text-lg">{title}</h3>
		<p class="mt-1 text-sm text-muted-foreground">{about}</p>
		<p class="mt-1 text-sm text-muted-foreground">{keys}</p>
	</div>
{/snippet}

<!-- What a place shows while the brand has nothing for it yet: what is missing, and where it is decided. -->
{#snippet empty(text: string)}
	<div class="grid justify-items-start gap-2 rounded-lg border-(length:--border-width) border-dashed border-border p-4 text-sm text-muted-foreground">
		<p>{text}</p>
		{#if team()}<a class="font-medium text-foreground underline underline-offset-4" href={studio}>Decide it in the studio</a>{/if}
	</div>
{/snippet}

<div class="@container grid grid-cols-1 gap-10">
	<!-- Tabs -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading(
			'Tabs',
			'Several panels in one place, one in view at a time, for things of the same kind side by side. The marker follows the chosen tab at the brand’s speed.',
			'Tab reaches the chosen tab and then its panel; the arrow keys move between tabs and show each at once, Home and End go to the first and the last.'
		)}

		<div class="grid min-w-0 gap-3">
			{@render label('In a bar')}
			<Tabs.Root bind:value={about}>
				<div class="-mx-1 overflow-x-auto px-1 py-1">
					<Tabs.List aria-label="About {name}">
						<Tabs.Trigger value="values">Values</Tabs.Trigger>
						<Tabs.Trigger value="voice">Voice</Tabs.Trigger>
						<Tabs.Trigger value="personality">Personality</Tabs.Trigger>
						<Tabs.Trigger value="imagery" disabled={!imagery} title={imagery ? undefined : 'Not decided yet'}>Imagery</Tabs.Trigger>
					</Tabs.List>
				</div>
				<Tabs.Content value="values" class="pt-2">
					{#if values.length}
						<dl class="grid gap-x-6 gap-y-4 @xl:grid-cols-2">
							{#each values as value (value.value)}
								<div class="grid min-w-0 content-start gap-1">
									<dt class="heading">{value.value}</dt>
									<dd class="text-sm text-muted-foreground">{value.meaning}</dd>
								</div>
							{/each}
						</dl>
					{:else if candidates.length}
						<div class="grid gap-3">
							<p class="text-sm text-muted-foreground">Not chosen yet. These are the candidates:</p>
							<div class="flex flex-wrap gap-2">
								{#each candidates as candidate (candidate.value)}<Badge variant="outline">{candidate.value}</Badge>{/each}
							</div>
						</div>
					{:else}
						{@render empty(`${name} has no values yet.`)}
					{/if}
				</Tabs.Content>
				<Tabs.Content value="voice" class="pt-2">
					{#if voice}
						<div class="grid gap-5 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
							<ul class="grid content-start gap-3">
								{#each voice.traits as trait (trait.trait)}
									<li class="grid gap-0.5">
										<span class="heading">{trait.trait}</span>
										<span class="text-sm text-muted-foreground">{trait.description}</span>
									</li>
								{/each}
							</ul>
							<figure class="grid content-start gap-2 rounded-lg bg-muted p-4">
								<blockquote class="heading text-lg">{voice.samples.headline}</blockquote>
								<figcaption class="text-sm text-muted-foreground">How {name} writes a headline</figcaption>
							</figure>
						</div>
					{:else}
						{@render empty(`How ${name} speaks is not decided yet.`)}
					{/if}
				</Tabs.Content>
				<Tabs.Content value="personality" class="pt-2">
					{#if personality.length}
						<p class="mb-3 text-sm text-muted-foreground">If {name} were a person, it would be:</p>
						<div class="flex flex-wrap gap-2">
							{#each personality as word (word)}<Badge variant="secondary">{word}</Badge>{/each}
						</div>
					{:else}
						{@render empty(`${name}'s personality is not written down yet.`)}
					{/if}
				</Tabs.Content>
				<Tabs.Content value="imagery" class="pt-2">
					{#if imagery}
						<p class="max-w-prose text-sm">{imagery.summary}</p>
						<div class="mt-3 flex flex-wrap gap-2">
							{#each imagery.attributes as attribute (attribute)}<Badge variant="outline">{attribute}</Badge>{/each}
						</div>
					{/if}
				</Tabs.Content>
			</Tabs.Root>
		</div>

		<div class="grid min-w-0 gap-3">
			{@render label('As a row of words')}
			<Tabs.Root bind:value={words}>
				<div class="-mx-1 overflow-x-auto px-1 pt-1">
					<Tabs.List variant="line" aria-label="{name}'s words, set three ways">
						<Tabs.Trigger value="headline">Headline</Tabs.Trigger>
						<Tabs.Trigger value="paragraph">Paragraph</Tabs.Trigger>
						<Tabs.Trigger value="button">Button</Tabs.Trigger>
					</Tabs.List>
				</div>
				<Tabs.Content value="headline" class="pt-3">
					<p class="heading text-2xl break-words @xl:text-3xl">{copy.headline}</p>
				</Tabs.Content>
				<Tabs.Content value="paragraph" class="pt-3">
					<p class="max-w-prose break-words">{copy.body || copy.headline}</p>
				</Tabs.Content>
				<Tabs.Content value="button" class="pt-3">
					<Button>{copy.button}</Button>
				</Tabs.Content>
			</Tabs.Root>
		</div>

		<div class="grid min-w-0 gap-3">
			{@render label('Upright, beside the panel')}
			<Tabs.Root bind:value={part} orientation="vertical" class="gap-4 data-[orientation=vertical]:flex-col @lg:data-[orientation=vertical]:flex-row">
				<Tabs.List aria-label="{name}'s strategy" class="w-full shrink-0 @lg:w-44">
					{#each filled as entry (entry.id)}
						<Tabs.Trigger value={entry.id}>{entry.title}</Tabs.Trigger>
					{/each}
					{#if competitors.length}
						<Tabs.Trigger value="competitors">Competitors</Tabs.Trigger>
					{/if}
					{#if !filled.length && !competitors.length}
						<Tabs.Trigger value="idea">The idea</Tabs.Trigger>
					{/if}
				</Tabs.List>
				{#each filled as entry (entry.id)}
					<Tabs.Content value={entry.id} class="grid content-start gap-1">
						<p class="eyebrow text-muted-foreground">{entry.what}</p>
						<p class="max-w-prose break-words">{strategy[entry.id]}</p>
					</Tabs.Content>
				{/each}
				{#if competitors.length}
					<Tabs.Content value="competitors">
						<ul class="grid gap-3">
							{#each competitors as competitor (competitor.name)}
								<li class="grid gap-0.5">
									<span class="font-medium">{competitor.name}</span>
									<span class="text-sm text-muted-foreground">{competitor.note}{competitor.colors ? ` In ${competitor.colors}.` : ''}</span>
								</li>
							{/each}
						</ul>
					</Tabs.Content>
				{/if}
				{#if !filled.length && !competitors.length}
					<Tabs.Content value="idea" class="grid content-start gap-3">
						<p class="max-w-prose break-words">{idea}</p>
						{@render empty('The strategy is not written yet: purpose, mission, vision, audience and positioning each get a tab here.')}
					</Tabs.Content>
				{/if}
			</Tabs.Root>
		</div>
	</div>

	<Separator />

	<!-- Accordion -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading(
			'Accordion',
			'Headings that each open what is under them, for long answers a reader only needs some of. One at a time, or several.',
			'Tab moves between the headings, as do the arrow keys, Home and End; Enter or Space opens and closes. Each heading is a real heading.'
		)}

		<div class="grid gap-8 @2xl:grid-cols-2">
			<div class="grid min-w-0 content-start gap-2">
				{@render label('One at a time')}
				<Accordion.Root type="single" bind:value={question}>
					{#each QUESTIONS as entry (entry.id)}
						<Accordion.Item value={entry.id}>
							<Accordion.Trigger>{entry.question}</Accordion.Trigger>
							<Accordion.Content class="text-muted-foreground">
								<p class="max-w-prose">{entry.answer}</p>
							</Accordion.Content>
						</Accordion.Item>
					{/each}
					<Accordion.Item value="use">
						<Accordion.Trigger>Can I use this look in my own project?</Accordion.Trigger>
						<Accordion.Content class="text-muted-foreground">
							<p class="max-w-prose">
								Yes. The theme turns a shadcn/ui project into {name}; the command is under
								<a class="font-medium text-foreground underline underline-offset-4" href="#use">Use it in a project</a>.
							</p>
						</Accordion.Content>
					</Accordion.Item>
				</Accordion.Root>
			</div>

			<div class="grid min-w-0 content-start gap-2">
				{@render label('Several at once, as cards')}
				<Accordion.Root type="multiple" bind:value={opened} class="grid gap-2">
					{#each BRAND_PAGES as entry (entry.id)}
						<Accordion.Item value={entry.id} disabled={!entry.ready} class="rounded-lg border-(length:--border-width) border-border bg-card px-4 text-card-foreground last:border-b-(length:--border-width)">
							<Accordion.Trigger class="py-3">
								<span>{entry.title}{#if !entry.ready}{' '}<span class="font-normal text-muted-foreground">(not decided yet)</span>{/if}</span>
							</Accordion.Trigger>
							<Accordion.Content class="grid gap-2 text-muted-foreground">
								<p>{entry.what}</p>
								<a class="justify-self-start font-medium text-foreground underline underline-offset-4" href={at(entry.path)}>Open {entry.title}</a>
							</Accordion.Content>
						</Accordion.Item>
					{/each}
				</Accordion.Root>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Collapsible -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading(
			'Collapsible',
			'One button that shows and hides the rest of something, such as a long list. It says what it does, not only an arrow.',
			'Enter or Space shows and hides; the focus stays on the button.'
		)}

		<Collapsible.Root bind:open={allPages} class="grid max-w-md min-w-0 gap-2">
			<div class="flex items-center justify-between gap-3">
				<p class="text-sm font-medium" id="{uid}-pages-title">The kit of {name} has {KIT_PAGES.length} pages</p>
				<Collapsible.Trigger class={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'shrink-0')} aria-describedby="{uid}-pages-title">
					{allPages ? 'Show fewer' : `Show all ${KIT_PAGES.length}`}
					<ChevronsUpDown aria-hidden="true" />
				</Collapsible.Trigger>
			</div>
			<ul class="grid gap-2" aria-labelledby="{uid}-pages-title">
				{#each KIT_PAGES.slice(0, FIRST) as entry (entry.id)}
					{@render kitPage(entry.title, entry.path)}
				{/each}
			</ul>
			<Collapsible.Content>
				<ul class="grid gap-2" aria-label="The other pages">
					{#each KIT_PAGES.slice(FIRST) as entry (entry.id)}
						{@render kitPage(entry.title, entry.path)}
					{/each}
				</ul>
			</Collapsible.Content>
		</Collapsible.Root>
	</div>

	{#snippet kitPage(title: string, path: string)}
		<li>
			<a
				href={at(path)}
				class="flex items-center justify-between gap-3 rounded-md border-(length:--border-width) border-border px-3 py-2 text-sm transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
			>
				<span class="truncate">{title}</span>
				<span class="shrink-0 font-mono text-xs text-muted-foreground">{path}</span>
			</a>
		</li>
	{/snippet}

	<Separator />

	<!-- Breadcrumb -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading(
			'Breadcrumb',
			'The way from the top of the site to the page that is open, each step a link back. It wraps on a narrow screen; long ways fold into a menu.',
			'Tab moves along the links; the last step is the page itself and is not a link.'
		)}

		<div class="grid gap-5">
			<div class="grid min-w-0 gap-2">
				{@render label('Plain')}
				<Breadcrumb.Root>
					<Breadcrumb.List>
						<Breadcrumb.Item><Breadcrumb.Link href={at('/kit')}>{name}</Breadcrumb.Link></Breadcrumb.Item>
						<Breadcrumb.Separator />
						<Breadcrumb.Item><Breadcrumb.Link href={at('/kit/components')}>Components</Breadcrumb.Link></Breadcrumb.Item>
						<Breadcrumb.Separator />
						<Breadcrumb.Item><Breadcrumb.Page>Navigation</Breadcrumb.Page></Breadcrumb.Item>
					</Breadcrumb.List>
				</Breadcrumb.Root>
			</div>

			<div class="grid min-w-0 gap-2">
				{@render label('Folded, with a menu for the steps between')}
				<Breadcrumb.Root aria-label="Breadcrumb, folded">
					<Breadcrumb.List>
						<Breadcrumb.Item><Breadcrumb.Link href={at('/kit')}>{name}</Breadcrumb.Link></Breadcrumb.Item>
						<Breadcrumb.Separator />
						<Breadcrumb.Item>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger class="flex items-center rounded-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Show the steps between">
									<Breadcrumb.Ellipsis class="size-5" />
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="start">
									<DropdownMenu.Item onSelect={() => goto(at('/kit/components'))}>Components</DropdownMenu.Item>
									<DropdownMenu.Item onSelect={() => goto(`${at('/kit/components')}#navigation`)}>Navigation</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						</Breadcrumb.Item>
						<Breadcrumb.Separator />
						<Breadcrumb.Item><Breadcrumb.Page>Breadcrumb</Breadcrumb.Page></Breadcrumb.Item>
					</Breadcrumb.List>
				</Breadcrumb.Root>
			</div>

			<div class="grid min-w-0 gap-2">
				{@render label('With slashes, and a step that is a menu of its neighbours')}
				<Breadcrumb.Root aria-label="Breadcrumb, with slashes">
					<Breadcrumb.List>
						<Breadcrumb.Item><Breadcrumb.Link href={at('/kit')}>{name}</Breadcrumb.Link></Breadcrumb.Item>
						<Breadcrumb.Separator><Slash class="-rotate-12" /></Breadcrumb.Separator>
						<Breadcrumb.Item>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger class="flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:text-foreground">
									Brand<ChevronDown class="size-3.5" aria-hidden="true" />
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="start">
									{#each brandPages as entry (entry.id)}
										<DropdownMenu.Item onSelect={() => goto(at(entry.path))}>{entry.title}</DropdownMenu.Item>
									{/each}
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						</Breadcrumb.Item>
						<Breadcrumb.Separator><Slash class="-rotate-12" /></Breadcrumb.Separator>
						<Breadcrumb.Item><Breadcrumb.Page>Colours</Breadcrumb.Page></Breadcrumb.Item>
					</Breadcrumb.List>
				</Breadcrumb.Root>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Pagination -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading(
			'Pagination',
			'The pages of a long list, with Previous and Next, the first and the last page, and dots for those left out.',
			'Tab reaches the row; the arrow keys move along it, Home and End to its ends; Enter or Space opens a page.'
		)}

		<div class="grid min-w-0 gap-3">
			{@render label(`The ${TOKENS.length} colour roles of ${name}'s theme`)}
			<ul id="{uid}-roles" class="grid gap-2 @xl:grid-cols-2" aria-label="Colour roles {rolesFrom} to {rolesTo}">
				{#each roles as role (role)}
					<li class="flex min-w-0 items-center gap-3 rounded-md border-(length:--border-width) border-border bg-card p-2 text-card-foreground">
						<span class="size-8 shrink-0 rounded-sm border-(length:--border-width) border-border" style:background-color="var(--{role})" aria-hidden="true"></span>
						<span class="grid min-w-0">
							<span class="truncate font-mono text-xs">--{role}</span>
							<span class="truncate text-sm text-muted-foreground">{ROLE_NOTES[role]}</span>
						</span>
					</li>
				{/each}
			</ul>
			<p class="text-sm text-muted-foreground" aria-live="polite">Showing {rolesFrom} to {rolesTo} of {TOKENS.length}.</p>
			<Pagination.Root count={TOKENS.length} perPage={PER_PAGE} bind:page={rolesPage} aria-label="Pages of colour roles" aria-controls="{uid}-roles">
				{#snippet children({ pages, currentPage })}
					<Pagination.Content>
						<Pagination.Item><Pagination.PrevButton /></Pagination.Item>
						{#each pages as item (item.key)}
							<Pagination.Item>
								{#if item.type === 'ellipsis'}
									<Pagination.Ellipsis />
								{:else}
									<Pagination.Link page={item} isActive={currentPage === item.value} />
								{/if}
							</Pagination.Item>
						{/each}
						<Pagination.Item><Pagination.NextButton /></Pagination.Item>
					</Pagination.Content>
				{/snippet}
			</Pagination.Root>
		</div>

		<div class="grid min-w-0 gap-3">
			{@render label('Many pages, and small')}
			<Pagination.Root count={LONG} perPage={10} bind:page={longPage} aria-label="Pages of a long list">
				{#snippet children({ pages, currentPage })}
					<Pagination.Content>
						<Pagination.Item><Pagination.PrevButton /></Pagination.Item>
						{#each pages as item (item.key)}
							<Pagination.Item>
								{#if item.type === 'ellipsis'}
									<Pagination.Ellipsis />
								{:else}
									<Pagination.Link page={item} isActive={currentPage === item.value} />
								{/if}
							</Pagination.Item>
						{/each}
						<Pagination.Item><Pagination.NextButton /></Pagination.Item>
					</Pagination.Content>
				{/snippet}
			</Pagination.Root>
			<Pagination.Root count={LONG} perPage={10} bind:page={longPage} siblingCount={0} aria-label="Pages of a long list, small">
				{#snippet children({ pages, currentPage })}
					<Pagination.Content>
						<Pagination.Item><Pagination.PrevButton class="h-8" /></Pagination.Item>
						{#each pages as item (item.key)}
							<Pagination.Item>
								{#if item.type === 'ellipsis'}
									<Pagination.Ellipsis class="size-8" />
								{:else}
									<Pagination.Link page={item} size="sm" class="min-w-8" isActive={currentPage === item.value} />
								{/if}
							</Pagination.Item>
						{/each}
						<Pagination.Item><Pagination.NextButton class="h-8" /></Pagination.Item>
					</Pagination.Content>
				{/snippet}
			</Pagination.Root>
			<p class="text-center text-sm text-muted-foreground" aria-live="polite">Page {longPage} of {LONG / 10}</p>
		</div>
	</div>

	<Separator />

	<!-- Menubar -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading(
			'Menubar',
			'A row of menus, as at the top of a desktop program, for a tool with many commands. Each menu opens under its name; a line can tick, choose one of several, or open a menu of its own.',
			'Tab reaches the bar; the arrow keys move along it, and from menu to menu once one is open; Enter, Space or the down arrow opens a menu, Escape closes it.'
		)}

		<div class="grid gap-4">
			<Menubar.Root aria-label="Preview of {name}" class="h-auto min-h-9 flex-wrap" onkeydown={viewKeys}>
				<Menubar.Menu>
					<Menubar.Trigger class="max-w-40"><span class="truncate">{name}</span></Menubar.Trigger>
					<Menubar.Content>
						<Menubar.Item onSelect={() => goto(at('/kit/story'))}>The story of {name}</Menubar.Item>
						<Menubar.Item onSelect={() => goto(at('/kit/colors'))}>Colours</Menubar.Item>
						<Menubar.Item onSelect={() => goto(at('/kit/downloads'))}>Downloads</Menubar.Item>
						<Menubar.Separator />
						<Menubar.Item disabled>Publish (in the studio)</Menubar.Item>
					</Menubar.Content>
				</Menubar.Menu>
				<Menubar.Menu>
					<Menubar.Trigger>Edit</Menubar.Trigger>
					<Menubar.Content>
						<Menubar.Item onSelect={() => copyText('headline', copy.headline)}>Copy the headline</Menubar.Item>
						<Menubar.Item onSelect={() => copyText('paragraph', copy.body || copy.headline)}>Copy the paragraph</Menubar.Item>
						<Menubar.Item onSelect={() => copyText('words on the button', copy.button)}>Copy the button's words</Menubar.Item>
						<Menubar.Separator />
						<Menubar.Item variant="destructive" onSelect={reset}>Reset the preview</Menubar.Item>
					</Menubar.Content>
				</Menubar.Menu>
				<Menubar.Menu>
					<Menubar.Trigger>View</Menubar.Trigger>
					<Menubar.Content onkeydowncapture={viewKeys}>
						<Menubar.CheckboxItem bind:checked={grid} aria-keyshortcuts="G">Grid<Menubar.Shortcut>G</Menubar.Shortcut></Menubar.CheckboxItem>
						<Menubar.CheckboxItem bind:checked={showButton} aria-keyshortcuts="B">Button<Menubar.Shortcut>B</Menubar.Shortcut></Menubar.CheckboxItem>
						<Menubar.Separator />
						<Menubar.RadioGroup bind:value={size} aria-labelledby="{uid}-size-label">
							<Menubar.Label id="{uid}-size-label" inset>Size of the headline (&minus; and +)</Menubar.Label>
							{#each SIZES as entry (entry.value)}
								<Menubar.RadioItem value={entry.value} closeOnSelect={false}>{entry.label}</Menubar.RadioItem>
							{/each}
						</Menubar.RadioGroup>
						<Menubar.Separator />
						<Menubar.Sub>
							<Menubar.SubTrigger inset>Alignment</Menubar.SubTrigger>
							<Menubar.SubContent>
								<Menubar.RadioGroup bind:value={align} aria-label="Alignment">
									{#each ALIGNS as entry (entry.value)}
										<Menubar.RadioItem value={entry.value}>{entry.label}</Menubar.RadioItem>
									{/each}
								</Menubar.RadioGroup>
							</Menubar.SubContent>
						</Menubar.Sub>
					</Menubar.Content>
				</Menubar.Menu>
			</Menubar.Root>

			<!-- What the menus do: a preview that changes with them. -->
			<div
				class={cn(
					'grid min-h-40 content-center gap-4 rounded-lg border-(length:--border-width) border-border bg-card p-6 text-card-foreground',
					grid && 'bg-[linear-gradient(to_right,var(--border)_var(--border-width),transparent_var(--border-width)),linear-gradient(to_bottom,var(--border)_var(--border-width),transparent_var(--border-width))] bg-size-[1.5rem_1.5rem]',
					align === 'center' ? 'justify-items-center text-center' : align === 'end' ? 'justify-items-end text-end' : 'justify-items-start text-start'
				)}
			>
				<p class={cn('heading break-words transition-[font-size]', HEADLINE_SIZE[size])}>{copy.headline}</p>
				{#if showButton}<span class={buttonVariants()}>{copy.button}</span>{/if}
			</div>
			<p class="min-h-5 text-sm text-muted-foreground" aria-live="polite">{said || 'G, B, plus and minus work while the focus is in the bar.'}</p>
		</div>

		<!-- The open menu, drawn in place, so a still picture and a printout show it too. -->
		<div inert aria-hidden="true" class="grid min-w-0 gap-2">
			{@render label('Open')}
			<div class="grid justify-items-start gap-2 overflow-hidden">
				<div class="flex h-9 items-center gap-1 rounded-md border-(length:--border-width) border-border bg-background p-1 shadow-xs">
					<span class={cn(Menubar.menubarTriggerClass, 'max-w-40')}><span class="truncate">{name}</span></span>
					<span class={Menubar.menubarTriggerClass}>Edit</span>
					<span class={Menubar.menubarTriggerClass} data-state="open">View</span>
				</div>
				<div class="flex max-w-full items-start gap-1">
					<div class={cn(Menubar.menubarPanel, 'w-56 max-w-full')}>
						<div class={cn(Menubar.menubarItemClass, 'ps-8')}>
							<span class="absolute start-2 flex size-3.5 items-center justify-center"><svg viewBox="0 0 24 24" class="size-4 fill-none stroke-current stroke-2"><path d="M20 6 9 17l-5-5" /></svg></span>Grid<span class="ms-auto ps-4 text-xs tracking-widest text-muted-foreground">G</span>
						</div>
						<div class={cn(Menubar.menubarItemClass, 'ps-8')}>Button<span class="ms-auto ps-4 text-xs tracking-widest text-muted-foreground">B</span></div>
						<div class="-mx-1 my-1 h-(--border-width) bg-border"></div>
						<div class="px-2 py-1.5 ps-8 text-xs font-medium text-muted-foreground">Size of the headline (&minus; and +)</div>
						<div class={cn(Menubar.menubarItemClass, 'ps-8')}>Small</div>
						<div class={cn(Menubar.menubarItemClass, 'ps-8')} data-highlighted>
							<span class="absolute start-2 flex size-3.5 items-center justify-center"><span class="size-2 rounded-full bg-current"></span></span>Regular
						</div>
						<div class={cn(Menubar.menubarItemClass, 'ps-8')}>Large</div>
						<div class="-mx-1 my-1 h-(--border-width) bg-border"></div>
						<div class={cn(Menubar.menubarItemClass, 'ps-8')} data-state="open">Alignment<ChevronDown class="ms-auto size-4 -rotate-90 rtl:rotate-90" /></div>
					</div>
				</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Every state, side by side -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		<div>
			<h3 class="heading text-lg">States</h3>
			<p class="mt-1 text-sm text-muted-foreground">Each control at rest, under the pointer, focused from the keyboard, chosen or open, and switched off.</p>
		</div>

		{#snippet tab(variant: Tabs.TabsListVariant, cell: Cell)}
			<div class={Tabs.tabsListVariants({ variant })} data-indicator="off" data-orientation="horizontal">
				<span class={cn(Tabs.tabsTriggerVariants({ variant }), cell.class)} data-state={cell.state ?? 'inactive'}>Values</span>
			</div>
		{/snippet}

		<div class="-mx-1 overflow-x-auto px-1 pb-1">
			<table class="w-full min-w-[40rem] border-separate border-spacing-y-3 text-start text-sm">
				<thead>
					<tr class="text-muted-foreground">
						<th scope="col" class="eyebrow pe-3 text-start font-medium"><span class="sr-only">Control</span></th>
						{#each STATES as state (state)}
							<th scope="col" class="eyebrow pe-3 text-start font-medium">{state}</th>
						{/each}
					</tr>
				</thead>
				<!-- Pictures of a state: inert, so the keyboard and a screen reader only meet the live controls above. -->
				<tbody inert>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Tab</th>
						{#each TAB_CELLS as cell, i (i)}
							<td class="pe-3">{@render tab('default', cell)}</td>
						{/each}
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Tab, in a row</th>
						{#each TAB_CELLS as cell, i (i)}
							<td class="pe-3">{@render tab('line', cell)}</td>
						{/each}
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Accordion</th>
						{#each ACCORDION_CELLS as cell, i (i)}
							<td class="pe-3">
								<span class={cn(Accordion.accordionTriggerClass, 'w-32 flex-none py-2', cell.class)} data-state={cell.state ?? 'closed'}>
									Who is it for?<ChevronDown class={Accordion.accordionChevronClass} />
								</span>
							</td>
						{/each}
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Breadcrumb</th>
						<td class="pe-3 text-muted-foreground"><span class={Breadcrumb.breadcrumbLinkClass}>Components</span></td>
						<td class="pe-3 text-muted-foreground"><span class={cn(Breadcrumb.breadcrumbLinkClass, 'text-foreground')}>Components</span></td>
						<td class="pe-3 text-muted-foreground"><span class={cn(Breadcrumb.breadcrumbLinkClass, 'text-foreground', FOCUS)}>Components</span></td>
						<td class="pe-3"><span class="text-foreground">Navigation</span></td>
						<td class="pe-3"><span class="text-xs text-muted-foreground" title="A step is a link or the page itself">n/a</span></td>
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Page</th>
						<td class="pe-3"><span class={cn(buttonVariants({ variant: 'ghost' }), 'min-w-9 px-2')}>2</span></td>
						<td class="pe-3"><span class={cn(buttonVariants({ variant: 'ghost' }), 'min-w-9 bg-accent px-2 text-accent-foreground dark:bg-accent/50')}>2</span></td>
						<td class="pe-3"><span class={cn(buttonVariants({ variant: 'ghost' }), 'min-w-9 px-2', FOCUS)}>2</span></td>
						<td class="pe-3"><span class={cn(buttonVariants({ variant: 'outline' }), 'min-w-9 px-2')}>2</span></td>
						<td class="pe-3"><span class={cn(buttonVariants({ variant: 'ghost' }), 'gap-1 px-2.5 opacity-50')}><ChevronDown class="size-4 rotate-90 rtl:-rotate-90" />Previous</span></td>
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Menu in a bar</th>
						<td class="pe-3"><span class={cn(Menubar.menubarTriggerClass, 'inline-flex')}>View</span></td>
						<td class="pe-3"><span class={cn(Menubar.menubarTriggerClass, 'inline-flex bg-accent text-accent-foreground')}>View</span></td>
						<td class="pe-3"><span class={cn(Menubar.menubarTriggerClass, 'inline-flex bg-accent text-accent-foreground', FOCUS)}>View</span></td>
						<td class="pe-3"><span class={cn(Menubar.menubarTriggerClass, 'inline-flex')} data-state="open">View</span></td>
						<td class="pe-3"><span class={cn(Menubar.menubarTriggerClass, 'inline-flex opacity-50')}>View</span></td>
					</tr>
				</tbody>
			</table>
		</div>
	</div>
</div>

<style>
	/* The pictures of a state are pictures: no pointer either. */
	[inert] {
		pointer-events: none;
	}
</style>
