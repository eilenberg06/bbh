<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { at } from '#lib/at.ts';
	import type { Option, OptionStep } from '#lib/brand.ts';
	import { askFor, provenance } from '#lib/components/studio/steps/describe.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VISUAL_STEPS, lookSoFar } from '#lib/look-so-far.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import { fontFaceCss, fontsHref, type Look } from '#lib/theme.ts';
	import type { Guide } from './guide.svelte.ts';
	import OptionStage from './OptionStage.svelte';
	import Propose from './Propose.svelte';
	import Question from './Question.svelte';
	import { STEP_QUESTIONS } from './screens.ts';

	/**
	 * The centre of the guide: the options on the table for one step, each drawn large in its own
	 * look. From 1024 px they stand side by side, each with its button; below that one is in view at
	 * a time, picked from a row of letters (arrow keys move between them), with one button at the
	 * bottom of the screen for the option in view. A pick is `choose`, as in the studio. Where a
	 * decision already stands, the screen says so and offers to keep it (`dismiss_options`).
	 * Looked back at with nothing on the table, it shows the decision the same way.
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
	const looks = $derived(options.map((option) => lookWith(option.value)));
	const href = $derived(fontsHref([base, ...looks]));
	const faces = $derived(fontFaceCss([base, ...looks], at));
	const name = $derived(VIEW_NAMES[step].toLowerCase());
	const written = $derived(step === 'voice' || step === 'imagery');

	/** The decision as a stage, for when nothing is on the table. */
	const decision = $derived.by(() => {
		const value = draft?.chosen[step];
		if (!draft || value === undefined) return undefined;
		const reason = draft.reasons[step];
		return { title: reason?.title ?? VIEW_NAMES[step], reason: reason?.reason ?? '', value, origin: draft.origins?.[step] };
	});

	// ---------- the option in view (below 1024 px) ----------

	let selected = $state(0);
	const radios: (HTMLElement | undefined)[] = $state([]);
	const inView = $derived(options[Math.min(selected, options.length - 1)]);

	function select(index: number, focus = false) {
		selected = (index + options.length) % options.length;
		if (focus) radios[selected]?.focus();
	}

	function keys(event: KeyboardEvent, index: number) {
		if (event.key === 'ArrowRight' || event.key === 'ArrowDown') select(index + 1, true);
		else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') select(index - 1, true);
		else if (event.key === 'Home') select(0, true);
		else if (event.key === 'End') select(options.length - 1, true);
		else return;
		event.preventDefault();
	}

	// ---------- picking ----------

	let picking = $state<string | null>(null);
	const busy = $derived(studio.isBusy());

	async function pick(option: Option) {
		if (busy) return;
		picking = option.label;
		const result = await studio.act('choose', { step, label: option.label });
		picking = null;
		// The next screen says what happened; the tool's reply is for a model.
		if (result) studio.notice = null;
	}

	let keeping = $state(false);
	async function keep() {
		keeping = true;
		const result = await studio.act('dismiss_options', { step });
		keeping = false;
		if (result) studio.notice = null;
	}

	/** Asking again needs a question first (the brand colour, or a text to write) on some steps; the others just run. */
	let again = $state(false);
	function others() {
		if (!draft) return;
		if (step === 'colors' || (written && !studio.state.agent)) again = true;
		else if (written) void guide.ask(`step:${step}`, askFor(step, draft));
		else void guide.suggest({ step });
	}

	const chooseWords = (option: Option) =>
		provenance(option.origin, sources).captured ? `Use ${option.label}, as it is today` : `Choose ${option.label}`;

	const COLUMNS: Record<number, string> = { 1: 'lg:max-w-3xl', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3' };
</script>

<svelte:head>
	{#if href}<link rel="stylesheet" {href} />{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

{#if !draft}
	<Question title="This step comes once a brand is started" />
{:else if again}
	<Propose {guide} {step} oncancel={() => (again = false)} />
{:else if !options.length}
	<div class="grid gap-8">
		<Question eyebrow={VIEW_NAMES[step]} title="The {name} of {draft.name}" why="This is decided. Other options can be put beside it; it stays until you pick one of them." />
		{#if decision}
			<OptionStage {draft} {sources} {step} option={decision} look={base} {mode} class="lg:max-w-3xl" />
		{/if}
		<div class="flex flex-wrap items-center gap-3">
			<Button variant="outline" disabled={busy} onclick={others}><RefreshCw aria-hidden="true" />Show other options</Button>
			<Button variant="ghost" href={at(`/studio?view=${step}`)}>Open it in the studio<ArrowRight aria-hidden="true" /></Button>
		</div>
	</div>
{:else}
	<div class="grid gap-6">
		<Question eyebrow={VIEW_NAMES[step]} {...STEP_QUESTIONS[step]} />

		{#if decided}
			<div class="flex flex-wrap items-center gap-3 rounded-lg border-(length:--border-width) border-border bg-card p-4 text-sm text-card-foreground" role="note">
				<p class="min-w-0 flex-1">
					A decision already stands for the {name}{decision ? `: ${decision.title}` : ''}. These are new options; it stays until you pick one of them.
				</p>
				<Button variant="outline" size="sm" disabled={busy} onclick={keep}>
					{#if keeping}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{/if}Keep what is decided
				</Button>
			</div>
		{/if}

		{#if options.length > 1}
			<div class="flex gap-2 lg:hidden" role="radiogroup" aria-label="Option in view">
				{#each options as option, i (option.label)}
					<button
						bind:this={radios[i]}
						type="button"
						role="radio"
						aria-checked={i === selected}
						aria-label="Option {option.label}: {option.title}"
						tabindex={i === selected ? 0 : -1}
						class={[
							'grid min-w-0 flex-1 gap-0.5 rounded-lg border-(length:--border-width) px-3 py-2 text-start transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
							i === selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground'
						]}
						onclick={() => select(i)}
						onkeydown={(event) => keys(event, i)}
					>
						<span class="text-sm font-semibold">{option.label}</span>
						<span class="truncate text-xs opacity-80" lang={draft.language}>{option.title}</span>
					</button>
				{/each}
			</div>
		{/if}

		<div class={['grid grid-cols-1 gap-4 lg:min-h-[calc(100dvh-22rem)]', COLUMNS[Math.min(options.length, 3)]]}>
			{#each options as option, i (option.label)}
				<OptionStage
					{draft}
					{sources}
					{step}
					{option}
					look={looks[i]}
					{mode}
					picking={picking === option.label}
					disabled={busy}
					onpick={() => pick(option)}
					class={i === Math.min(selected, options.length - 1) ? '' : 'max-lg:hidden'}
				/>
			{/each}
		</div>

		<div class="flex flex-wrap items-center gap-3">
			<Button variant="ghost" disabled={busy} onclick={others}><RefreshCw aria-hidden="true" />Other options</Button>
		</div>

		{#if inView}
			<!-- Below 1024 px: one button for the option in view, always in reach. -->
			<div class="sticky bottom-0 z-10 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6 lg:hidden">
				<Button class="w-full" size="lg" disabled={busy} onclick={() => pick(inView)}>
					{#if picking === inView.label}
						<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Recording…
					{:else}
						<Check aria-hidden="true" />{chooseWords(inView)}
					{/if}
				</Button>
			</div>
		{/if}
	</div>
{/if}
