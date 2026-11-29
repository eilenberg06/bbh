<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { tally } from '#lib/components/studio/sources/describe.ts';
	import { framePick } from '#lib/components/studio/shell/frame.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { VIEW_NAMES, viewFor } from '#lib/studio.ts';

	/**
	 * Offered above the two ways in when work already exists on this server: a brand in progress
	 * (its name, logo, how complete, what is next), or material collected and not yet adopted.
	 * The logo is the file measured to read on the page in this `mode` (as the studio's bar shows
	 * it), set on a tile of the ground it reads on where it needs one; the initial where none reads.
	 */
	let { studio, mode = 'light' }: { studio: Studio; mode?: 'light' | 'dark' } = $props();

	const draft = $derived(studio.state.draft);
	/** Signed off: the card says so, and its main way leads to the kit, which is what there is to see. */
	const signed = $derived(Boolean(draft?.published));
	const counts = $derived(tally(studio.state.sources));
	const next = $derived(viewFor(studio.state));
	const initial = $derived(draft?.name.trim().charAt(0).toUpperCase() ?? '');
	const picked = $derived(framePick(studio.state, mode, at));
	const logo = $derived(picked === undefined ? (studio.state.logo ? { address: at(studio.state.logo) } : null) : picked);
</script>

{#if draft}
	<section
		class="flex flex-wrap items-center gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5"
		aria-label={signed ? 'Brand signed off' : 'Brand in progress'}
	>
		<span
			class="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border-(length:--border-width) border-border bg-background"
			style:background-color={logo?.tile}
		>
			{#if logo}
				<img src={logo.address} alt="" class="size-10 object-contain" />
			{:else}
				<span class="heading text-xl" aria-hidden="true">{initial}</span>
			{/if}
		</span>
		<div class="min-w-0 flex-1">
			<p class="eyebrow text-muted-foreground">{signed ? 'Signed off' : 'In progress'}</p>
			<p class="heading truncate text-lg">{draft.name}</p>
			<div class="mt-1.5 flex items-center gap-3">
				<div
					class="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-muted"
					role="progressbar"
					aria-label="Complete"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={studio.state.completeness}
				>
					<div class="h-full rounded-full bg-primary transition-[width]" style="width: {studio.state.completeness}%"></div>
				</div>
				<span class="shrink-0 text-xs text-muted-foreground tabular-nums">
					{studio.state.completeness}% · {signed ? 'signed off' : next === 'finish' ? 'ready to finish' : `next: ${VIEW_NAMES[next]}`}
				</span>
			</div>
		</div>
		<div class="flex w-full flex-wrap gap-2 sm:w-auto">
			{#if signed}
				<Button variant="ghost" href={at('/studio')} class="max-sm:flex-1">Studio</Button>
				<Button href={at('/kit')} class="max-sm:flex-1">Open the brand kit<ArrowRight /></Button>
			{:else}
				{#if studio.state.next !== 'strategy' && studio.state.next !== 'start'}
					<Button variant="ghost" href={at('/kit')} class="max-sm:flex-1">Brand kit</Button>
				{/if}
				<Button href={at('/studio')} class="max-sm:flex-1">Continue<ArrowRight /></Button>
			{/if}
		</div>
	</section>
{:else if counts.total}
	<section
		class="flex flex-wrap items-center gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5"
		aria-label="Material collected"
	>
		<div class="min-w-0 flex-1">
			<p class="eyebrow text-muted-foreground">Collected, not adopted yet</p>
			<p class="text-sm">
				{counts.total} source{counts.total === 1 ? ' is' : 's are'} here already{counts.read ? `, ${counts.read} read` : ''}. Add more
				below, or continue in the studio and adopt them into the brand.
			</p>
		</div>
		<Button href={at('/studio?view=collect')} class="max-sm:w-full">Continue<ArrowRight /></Button>
	</section>
{/if}
