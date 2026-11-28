<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import FileSearch from '@lucide/svelte/icons/file-search';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import type { Draft, OptionStep } from '#lib/brand.ts';
	import { describe, type Mode } from '#lib/components/brand/kit.ts';
	import Specimen from '#lib/components/brand/Specimen.svelte';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import type { Look } from '#lib/theme.ts';
	import { decisionOrigin, provenance } from './describe.ts';
	import Provenance from './Provenance.svelte';

	/**
	 * A step that is decided: what it is, why, and where it came from (read from the brand's
	 * material, with what was seen, or proposed here). A decision marked for a second look offers
	 * "keep"; every decision offers "change", which opens the suggestions; a brand built from its
	 * material can also read the step from that material again. `compact` leaves the specimen out,
	 * for when new options are on the table below it.
	 */
	let {
		studio,
		draft,
		step,
		look,
		mode,
		compact = false,
		changing = false,
		onchange
	}: {
		studio: Studio;
		draft: Draft;
		step: OptionStep;
		look: Look;
		mode: Mode;
		compact?: boolean;
		/** The suggestions for a change are open. */
		changing?: boolean;
		onchange?: () => void;
	} = $props();

	const value = $derived(draft.chosen[step]!);
	const reason = $derived(draft.reasons[step]);
	const from = $derived(provenance(decisionOrigin(draft, step), studio.state.sources));
	const stale = $derived(draft.stale.includes(step));
	const readable = $derived(draft.path === 'existing' && studio.state.sources.some((source) => source.status === 'read'));
	const busy = $derived(studio.isBusy());
	const uid = $props.id();
</script>

<section class="overflow-hidden rounded-xl border-(length:--border-width) border-border shadow-sm" aria-labelledby="{uid}-title">
	<Theme {look} {mode} class="bg-background text-foreground">
		{#if stale}
			<div class="flex flex-wrap items-center gap-3 border-b border-border bg-muted px-5 py-3 text-sm" role="status">
				<span class="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true"></span>
				<p class="min-w-0 flex-1 text-pretty">
					Decided before an earlier step changed, so it may no longer fit. Keep it as it is, or change it.
				</p>
				<Button size="sm" onclick={() => studio.act('keep', { step })} disabled={busy}>
					{#if studio.isBusy('keep')}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<Check aria-hidden="true" />{/if}Keep
				</Button>
			</div>
		{/if}

		<header class="grid gap-3 px-5 pt-5 pb-5 sm:px-6">
			<p class="flex flex-wrap items-center gap-2">
				<span class="eyebrow text-muted-foreground">{compact ? 'Decided so far' : 'Decided'}</span>
				<Provenance provenance={from} />
			</p>
			<h3 id="{uid}-title" class="heading text-2xl/[1.15] text-balance">{reason?.title ?? describe(draft, step)}</h3>
			{#if reason?.reason}<p class="max-w-[68ch] text-[15px]/6 text-pretty text-muted-foreground">{reason.reason}</p>{/if}
			{#if compact && reason?.title}<p class="text-sm">{describe(draft, step)}</p>{/if}
			{#if from.captured}<Provenance provenance={from} detail />{/if}
			<div class="flex flex-wrap items-center gap-2 pt-1">
				{#if !changing && onchange}
					<Button variant="outline" onclick={onchange} disabled={busy}>Change</Button>
				{/if}
				{#if readable}
					<Button
						variant="ghost"
						onclick={() => studio.act('adopt_brand', { redo: [step] })}
						disabled={busy}
						title="Read this step from the brand's material again. If the reading is clear it replaces the decision; if not, the reading comes back as options."
					>
						{#if studio.isBusy('adopt_brand')}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else if from.captured}<RefreshCw aria-hidden="true" />{:else}<FileSearch aria-hidden="true" />{/if}
						{from.captured ? 'Read it again from your material' : 'Back to what your material shows'}
					</Button>
				{/if}
			</div>
		</header>

		{#if !compact}
			<div class="@container border-t border-border px-5 pt-5 pb-6 sm:px-6">
				<Specimen {draft} {step} {value} {look} detail />
			</div>
		{/if}
	</Theme>
</section>
