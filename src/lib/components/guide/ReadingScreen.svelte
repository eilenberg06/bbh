<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import { at } from '#lib/at.ts';
	import type { Finding } from '#lib/audit.ts';
	import { STEPS, type DecisionArea, type OptionStep } from '#lib/brand.ts';
	import { fromSources } from '#lib/components/studio/foundation/foundation.ts';
	import { personError } from '#lib/components/studio/shell/frame.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { lookSoFar } from '#lib/look-so-far.ts';
	import ChoiceTile from './ChoiceTile.svelte';
	import type { Guide } from './guide.svelte.ts';
	import OptionVisual from './OptionVisual.svelte';
	import Question from './Question.svelte';
	import { listed, readingQuestion, readingWhy, strategyRows } from './screens.ts';

	/**
	 * A reading of the material the audit is not sure of, as a yes-or-no question: "Is this what
	 * the brand says about itself?" The thing itself comes first and is the content of the screen:
	 * the strategy in the brand's own words, section by section, what the material states first and
	 * a quiet mark on what was read between the lines; for a look, the decision drawn in it; for the
	 * logo, the logo. Then two large answers: "Yes, that is right" (`accept_finding`, the answer most
	 * give, so it carries the brand colour) and "No, change it", which goes where it is changed (the
	 * sections one after the other, or other options for the step). Last and small: where it was
	 * read, and what the material does not answer (the guide asks those on screens of their own).
	 */
	let { guide, finding, mode }: { guide: Guide; finding: Finding; mode: 'light' | 'dark' } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const area = $derived(finding.area);
	const step = $derived((STEPS as readonly string[]).includes(area) && area !== 'values' ? (area as OptionStep) : undefined);
	const look = $derived(lookSoFar(draft, studio.state.preview?.look));
	const strategy = $derived(draft && area === 'strategy' ? strategyRows(draft) : null);
	const logo = $derived(studio.state.logo ? at(studio.state.logo) : null);
	const busy = $derived(studio.isBusy());

	let answered = $state<'yes' | 'no' | null>(null);
	let problem = $state<string | null>(null);

	async function yes() {
		if (busy || answered) return;
		answered = 'yes';
		problem = null;
		const result = await guide.answer(() => studio.act('accept_finding', { finding: finding.id }));
		answered = null;
		if (!result) {
			problem = personError(studio.error ?? 'That did not work.');
			studio.error = null;
		} else studio.notice = null;
	}

	/** Where "No" leads: the sections to correct one after the other, or the step with other options. */
	const instead = $derived.by(() => {
		if (area === 'strategy' && strategy) {
			const order = [...strategy.rows].sort((a, b) => Number(b.basis === 'implied') - Number(a.basis === 'implied'));
			return { line: 'Correct the sections one after the other, in your own words.', ids: order.map((row) => `strategy:${row.field}`) };
		}
		if (area === 'logo') return { line: 'Choose another drawing, or have one drawn.', ids: ['step:logo'] };
		if (step) return { line: 'Look at other options and pick one.', ids: [`step:${step}`] };
		return { line: 'Change it in the studio.', ids: [] };
	});

	function no() {
		if (busy) return;
		if (instead.ids.length) guide.look(instead.ids);
	}

	const where = $derived(fromSources(draft?.origins?.[area as DecisionArea]?.sources ?? [], studio.state.sources));
	const between = $derived(Boolean(strategy?.rows.some((row) => row.basis === 'implied')));
</script>

{#if draft}
	<div class="grid gap-6">
		<Question eyebrow="Read from your material" title={readingQuestion(area, draft.name)} />

		<!-- The thing itself, first. -->
		<div class="min-w-0" data-rise style:--rise="1">
			{#if strategy}
				<dl class="grid gap-x-8 gap-y-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm md:grid-cols-2 sm:p-6">
					{#each strategy.rows as row (row.field)}
						<div class="grid min-w-0 content-start gap-1">
							<dt class="flex flex-wrap items-baseline gap-x-2">
								<span class="eyebrow text-muted-foreground">{row.label}</span>
								{#if row.basis === 'implied'}<span class="text-xs text-muted-foreground italic">read between the lines</span>{/if}
							</dt>
							<dd class="line-clamp-4 text-base/snug text-pretty break-words" lang={draft.language}>{row.words}</dd>
						</div>
					{/each}
				</dl>
			{:else if area === 'values' && draft.chosen.values}
				<dl class="grid gap-x-8 gap-y-3 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm md:grid-cols-2 sm:p-6" lang={draft.language}>
					{#each draft.chosen.values as value, index (index)}
						<div class="grid gap-0.5"><dt class="heading text-lg">{value.value}</dt><dd class="text-sm text-muted-foreground">{value.meaning}</dd></div>
					{/each}
				</dl>
			{:else if area === 'logo' && logo}
				<!-- On the brand's own light page, where a logo read from the material is made to stand. -->
				<Theme {look} mode="light" class="grid min-h-52 place-items-center overflow-hidden rounded-xl border-(length:--border-width) border-border bg-background p-8 shadow-sm">
					<img src={logo} alt="The logo that was read" class="max-h-36 w-full max-w-md object-contain" />
				</Theme>
			{:else if step && draft.chosen[step] !== undefined}
				<div class="max-w-xl overflow-hidden rounded-xl border-(length:--border-width) border-border shadow-sm">
					<OptionVisual {draft} {step} value={draft.chosen[step]!} look={step in look ? { ...look, [step]: draft.chosen[step] } : look} {mode} playing class="h-56" />
				</div>
			{:else}
				<p class="text-base">{finding.title}</p>
			{/if}
		</div>

		<!-- The answers. -->
		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
			<div class="grid min-w-0" data-rise style:--rise="2">
				<ChoiceTile
					kind="button"
					data-answer="yes"
					emphasis
					selected={answered === 'yes'}
					busy={answered === 'yes' && busy}
					disabled={busy && answered !== 'yes'}
					icon={Check}
					title="Yes, that is right"
					line="It stays as it is."
					onclick={yes}
				/>
			</div>
			<div class="grid min-w-0" data-rise style:--rise="3">
				{#if instead.ids.length}
					<ChoiceTile kind="button" data-answer="no" disabled={busy} icon={PenLine} title="No, change it" line={instead.line} onclick={no} />
				{:else}
					<ChoiceTile kind="link" data-answer="no" href={at('/studio?view=values')} icon={PenLine} title="No, change it" line={instead.line} />
				{/if}
			</div>
		</div>

		{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}

		<!-- Last and small: how sure the reading is, and what the material leaves open. -->
		<div class="grid max-w-3xl gap-1 text-sm text-muted-foreground" data-rise style:--rise="4">
			<p>{readingWhy(area, where, between)}</p>
			{#if strategy?.missing.length}
				<p>Not in the material: {listed(strategy.missing)}. {strategy.missing.length === 1 ? 'It comes' : 'These come'} next.</p>
			{/if}
		</div>
	</div>
{/if}
