<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { at } from '#lib/at.ts';
	import type { Option, OptionStep, Origin, StepValue } from '#lib/brand.ts';
	import FontStatus from '#lib/components/brand/FontStatus.svelte';
	import AnchorPicker from '#lib/components/studio/steps/AnchorPicker.svelte';
	import { askFor, provenance } from '#lib/components/studio/steps/describe.ts';
	import WriteImagery from '#lib/components/studio/steps/WriteImagery.svelte';
	import WriteVoice from '#lib/components/studio/steps/WriteVoice.svelte';
	import { elapsedText, personError } from '#lib/components/studio/shell/frame.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VISUAL_STEPS, lookSoFar } from '#lib/look-so-far.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import { fontFaceCss, fontsHref, type Look } from '#lib/theme.ts';
	import { cn } from '#lib/utils.ts';
	import ChoiceGroup from './ChoiceGroup.svelte';
	import ChoiceTile from './ChoiceTile.svelte';
	import type { Guide } from './guide.svelte.ts';
	import NoneField from './NoneField.svelte';
	import OptionStage from './OptionStage.svelte';
	import OptionVisual from './OptionVisual.svelte';
	import Propose from './Propose.svelte';
	import Question from './Question.svelte';
	import { Rethink } from './rethink.svelte.ts';
	import RethinkNote from './RethinkNote.svelte';
	import { STEP_QUESTIONS, noneOfThese, noteRequest, optionLine, othersOf, unseenPresets } from './screens.ts';

	/**
	 * The centre of the guide: the options on the table for one step, each one large tile that shows
	 * one strong view of it in its own look, a letter, a short title and one line. Tapping a tile
	 * marks it (a bold border in the brand colour); the one button under the row then takes it
	 * (`choose`, as in the studio), so a pick is never an accident. Where a decision already stands,
	 * it is the first tile and marked from the start, and taking it keeps it (`dismiss_options`).
	 * Each tile has its details (the whole reason, the full specimen, a page with the option) behind
	 * one quiet disclosure. Under it all, "none of these": the person's words for new options. From
	 * 768 px the tiles stand side by side; below that one is in view, picked from a row of letters.
	 */
	let {
		guide,
		step,
		options,
		decided,
		mode
	}: { guide: Guide; step: OptionStep; options: Option[]; decided: boolean; mode: 'light' | 'dark' } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const sources = $derived(studio.state.sources);
	const base = $derived(lookSoFar(draft, studio.state.preview?.look));
	const lookWith = (value: unknown): Look => ((VISUAL_STEPS as readonly string[]).includes(step) ? { ...base, [step]: value } : base);
	const name = $derived(VIEW_NAMES[step].toLowerCase());
	const written = $derived(step === 'voice' || step === 'imagery');
	const busy = $derived(studio.isBusy());

	/** One answer on the row: the decision that stands, or an option on the table. */
	type Entry = { key: string; letter?: string; title: string; line: string; value: StepValue[OptionStep]; look: Look; origin?: Origin; option?: Option };

	const current = $derived.by<Entry | undefined>(() => {
		const value = draft?.chosen[step];
		if (!draft || value === undefined) return undefined;
		const reason = draft.reasons[step];
		return {
			key: 'current',
			title: reason?.title ?? `The ${name} decided`,
			line: 'What is decided now. It stays if you keep it.',
			value,
			look: lookWith(value),
			origin: draft.origins?.[step]
		};
	});
	const entries = $derived<Entry[]>([
		...(decided && current ? [current] : []),
		...options.map((option) => ({
			key: option.label,
			letter: option.label,
			title: option.title,
			line: optionLine(option.reason, 90),
			value: option.value,
			look: lookWith(option.value),
			origin: option.origin,
			option
		}))
	]);
	const href = $derived(fontsHref([base, ...entries.map((entry) => entry.look)]));
	const faces = $derived(fontFaceCss([base, ...entries.map((entry) => entry.look)], at));

	// ---------- the mark ----------

	/** The marked answer, or -1 for none yet. A standing decision is marked from the start. */
	let selected = $state(-1);
	const table = $derived(options.map((option) => `${option.label}:${option.title}:${JSON.stringify(option.value).length}`).join('|'));
	let fresh = $state(false);
	let seenTable = '';
	$effect(() => {
		const now = table;
		if (now === seenTable) return;
		fresh = seenTable !== '';
		seenTable = now;
		selected = decided && current ? 0 : -1;
	});
	/** On a phone, the tile in view: the marked one, else the first. */
	const inView = $derived(Math.max(0, Math.min(selected, entries.length - 1)));
	const picked = $derived(selected >= 0 ? entries[selected] : undefined);

	// Note which presets the person has seen here, so "three others" are others.
	$effect(() => {
		const ids = [...options.map((option) => (option.value as { id?: string }).id), (draft?.chosen[step] as { id?: string } | undefined)?.id].filter(
			(id): id is string => typeof id === 'string'
		);
		guide.sawPresets(step, ids);
	});

	// ---------- taking it ----------

	let taking = $state(false);
	let taken = $state(false);

	const confirmWords = (entry: Entry | undefined) => {
		if (!entry) return 'Pick one above';
		if (entry.key === 'current') return 'Keep what is decided';
		return provenance(entry.origin, sources).captured ? `Use ${entry.letter}, as it is today` : `Choose ${entry.letter}`;
	};

	async function take() {
		const entry = picked;
		if (!entry || busy || taking) return;
		taking = true;
		const result = await guide.answer(async () => {
			const done = entry.option ? await studio.act('choose', { step, label: entry.option.label }) : await studio.act('dismiss_options', { step });
			if (done) {
				taken = true;
				// The next screen says what happened; the tool's reply is for a model.
				studio.notice = null;
			}
			return done;
		});
		taking = false;
		taken = false;
		if (!result) return;
	}

	// ---------- none of these ----------

	const seenIds = $derived(guide.shownPresets[step] ?? []);
	const none = $derived(noneOfThese(step, Boolean(studio.state.agent), unseenPresets(step, seenIds).length));
	// svelte-ignore state_referenced_locally
	const rethink = new Rethink(guide, () => table);
	const asking = $derived(rethink.asking);
	let since = $state(0);
	let seconds = $state('');
	$effect(() => {
		if (!asking) return;
		since = Date.now();
		const timer = setInterval(() => (seconds = elapsedText((Date.now() - since) / 1000)), 1000);
		return () => {
			clearInterval(timer);
			seconds = '';
		};
	});

	async function send(text: string): Promise<boolean> {
		if (!draft) return false;
		return rethink.ask(noteRequest(step, draft.name, text));
	}

	let anchor = $state<string | undefined>(undefined);
	let othersProblem = $state<string | null>(null);
	async function threeOthers() {
		const three = othersOf(step, seenIds);
		if (!three) return;
		othersProblem = null;
		const result = await guide.during('note', () => studio.act(`propose_${step}`, { options: three }));
		if (!result) {
			othersProblem = personError(studio.error ?? 'That did not work.');
			studio.error = null;
		} else studio.notice = null;
	}

	/** Nothing on the table and a decision to look at: other options are asked for here. */
	let again = $state(false);
	function others() {
		if (!draft) return;
		if (step === 'colors' || (written && !studio.state.agent)) again = true;
		else if (written) void guide.ask(`step:${step}`, askFor(step, draft));
		else void guide.suggest({ step });
	}

	/** Which details are open: their contents are drawn only then. */
	let opened = $state<Record<string, boolean>>({});

	const COLUMNS: Record<number, string> = { 1: 'md:max-w-md', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-2 xl:grid-cols-4' };
	const VISUAL = 'h-48 lg:h-52';
</script>

<svelte:head>
	{#if href}<link rel="stylesheet" {href} />{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

{#snippet details(entry: Entry)}
	<details class="group/details mt-2 text-sm" ontoggle={(event) => (opened = { ...opened, [entry.key]: event.currentTarget.open })}>
		<summary
			class="w-fit cursor-pointer rounded-sm px-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
		>
			Details<span class="sr-only"> of {entry.letter ? `option ${entry.letter}` : 'the decision'}</span>
		</summary>
		{#if draft && opened[entry.key]}
			<div class="mt-3">
				<OptionStage
					{draft}
					{sources}
					{step}
					option={entry.option ?? { title: entry.title, reason: draft.reasons[step]?.reason ?? '', value: entry.value, origin: entry.origin }}
					look={entry.look}
					{mode}
				/>
			</div>
		{/if}
	</details>
{/snippet}

{#if !draft}
	<Question title="This step comes once a brand is started" />
{:else if again}
	<Propose {guide} {step} oncancel={() => (again = false)} />
{:else if !options.length}
	<div class="grid gap-6">
		<Question eyebrow={VIEW_NAMES[step]} title="The {name} of {draft.name}" why="This is decided. Other options can be put beside it; it stays until you pick one of them." />
		{#if current}
			<div class="grid max-w-md">
				<ChoiceTile kind="button" selected title={current.title} line={current.line} aria-label="The {name} decided: {current.title}" tabindex={-1}>
					{#snippet visual()}<OptionVisual {draft} {step} value={current.value} look={current.look} {mode} playing class={VISUAL} />{/snippet}
				</ChoiceTile>
				{@render details(current)}
			</div>
		{/if}
		<div class="flex flex-wrap items-center gap-3" data-rise style:--rise="2">
			<Button size="lg" disabled={busy} onclick={others}><RefreshCw aria-hidden="true" />Show other options</Button>
			<Button variant="ghost" href={at(`/studio?view=${step}`)}>Open it in the studio<ArrowRight aria-hidden="true" /></Button>
		</div>
		{#if step === 'fonts'}<FontStatus state={studio.state} upload={at('/studio?view=collect')} class="max-w-3xl" />{/if}
	</div>
{:else}
	<div class="grid gap-5">
		<Question eyebrow={VIEW_NAMES[step]} title={STEP_QUESTIONS[step].title} why={decided ? `A decision stands. Keep it, or take one of the new options.` : STEP_QUESTIONS[step].why} />

		{#if entries.length > 1}
			<div class="flex gap-2 md:hidden" data-letters data-rise style:--rise="1">
				<ChoiceGroup label="Option in view" count={entries.length} onselect={(i) => (selected = i)} class="flex w-full gap-2">
					{#each entries as entry, i (entry.key)}
						<button
							type="button"
							role="radio"
							data-index={i}
							aria-checked={i === selected}
							aria-label={entry.letter ? `Option ${entry.letter}: ${entry.title}` : `The decision: ${entry.title}`}
							tabindex={i === inView ? 0 : -1}
							class={cn(
								'grid h-12 min-w-0 flex-1 place-items-center rounded-lg border-2 text-base font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
								i === selected ? 'border-primary bg-primary text-primary-foreground ring-2 ring-primary' : 'border-border bg-card text-card-foreground'
							)}
							onclick={() => (selected = i)}
						>
							{#if i === selected}<span class="inline-flex items-center gap-1"><Check class="size-4" strokeWidth={3} aria-hidden="true" />{entry.letter ?? 'Now'}</span>{:else}{entry.letter ?? 'Now'}{/if}
						</button>
					{/each}
				</ChoiceGroup>
			</div>
		{/if}

		<div class="relative">
			<ChoiceGroup
				label="The options for the {name}"
				count={entries.length}
				onselect={(i) => (selected = i)}
				class={cn('grid grid-cols-1 items-start gap-4', COLUMNS[Math.min(entries.length, 4)], asking && 'pointer-events-none opacity-50')}
				data-options
			>
				{#each entries as entry, i (entry.key)}
					<div class={cn('min-w-0', i !== inView && 'max-md:hidden')} data-rise style:--rise={i + 1}>
						<ChoiceTile
							kind="radio"
							data-index={i}
							tabindex={i === (selected >= 0 ? selected : 0) ? 0 : -1}
							selected={i === selected}
							quiet={selected >= 0 && i !== selected}
							busy={taking && i === selected}
							disabled={busy && !taking}
							letter={entry.letter}
							title={entry.key === 'current' ? `Now: ${entry.title}` : entry.title}
							line={entry.line}
							onclick={() => (selected = i)}
						>
							{#snippet visual()}<OptionVisual {draft} {step} value={entry.value} look={entry.look} {mode} playing={i === selected} class={VISUAL} />{/snippet}
						</ChoiceTile>
						{@render details(entry)}
					</div>
				{/each}
			</ChoiceGroup>
			{#if asking}
				<p class="absolute inset-x-0 top-16 mx-auto flex w-fit max-w-[90%] items-center gap-3 rounded-full bg-card px-4 py-2 text-sm text-card-foreground shadow-md" role="status">
					<LoaderCircle class="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
					<span>Writing three new options{seconds ? ` · ${seconds}` : ''}</span>
				</p>
			{/if}
		</div>

		{#if fresh && !asking}<p class="sr-only" role="status">New options are on the table.</p>{/if}

		<!-- On a small screen the button sticks to the bottom, above the microphone's bar where there is one (`--talk-room`, TalkButton). -->
		<div
			class="flex flex-wrap items-center gap-3 max-md:sticky max-md:bottom-[var(--talk-room,0px)] max-md:z-10 max-md:-mx-4 max-md:border-t max-md:border-border max-md:bg-background/95 max-md:px-4 max-md:py-3 max-md:backdrop-blur-sm"
			data-rise
			style:--rise={entries.length + 1}
		>
			<Button size="lg" class="max-md:w-full md:min-w-56" disabled={!picked || busy || asking} onclick={take}>
				{#if taken}
					<Check aria-hidden="true" />{picked?.key === 'current' ? 'Kept' : 'Chosen'}
				{:else if taking}
					<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Recording…
				{:else}
					{#if picked}<Check aria-hidden="true" />{/if}{confirmWords(picked)}
				{/if}
			</Button>
		</div>

		<div data-rise style:--rise={entries.length + 2}>
			{#if none.kind === 'ask'}
				<NoneField label={none.label} hint={none.hint} busy={asking} disabled={busy && !asking} lang={draft.language} onsend={send}>
					<RethinkNote {rethink} {busy} />
				</NoneField>
			{:else if none.kind === 'others'}
				<div class="grid max-w-3xl gap-1.5">
					<p class="text-sm font-medium">{none.label}</p>
					<div>
						<Button variant="outline" disabled={busy} onclick={threeOthers}>
							{#if asking}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<RefreshCw aria-hidden="true" />{/if}Show three others
						</Button>
					</div>
					<p class="text-xs text-muted-foreground">{none.hint}</p>
					{#if othersProblem}<p class="text-sm text-destructive" role="alert">{othersProblem}</p>{/if}
				</div>
			{:else if none.kind === 'write'}
				<details class="max-w-3xl">
					<summary class="w-fit cursor-pointer rounded-sm text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring">{none.label}</summary>
					<p class="mt-1 text-xs text-muted-foreground">{none.hint}</p>
					<div class="mt-4 grid gap-4">
						{#if step === 'colors'}
							<AnchorPicker bind:value={anchor} />
							<div class="flex flex-wrap items-center gap-3">
								<Button variant="outline" disabled={busy || !anchor} onclick={() => guide.suggest({ step, anchor })}><Sparkles aria-hidden="true" />Show three palettes</Button>
								{#if !anchor}<span class="text-sm text-muted-foreground">Pick a brand colour first.</span>{/if}
							</div>
						{:else if step === 'voice'}
							<WriteVoice {studio} {draft} />
						{:else}
							<WriteImagery {studio} {draft} />
						{/if}
					</div>
				</details>
			{:else}
				<p class="text-xs text-muted-foreground">{none.hint}</p>
			{/if}
		</div>

		<!-- Under everything: where the faces stand is a note, not a fourth option. -->
		{#if step === 'fonts'}<FontStatus state={studio.state} upload={at('/studio?view=collect')} class="max-w-3xl" />{/if}
	</div>
{/if}
