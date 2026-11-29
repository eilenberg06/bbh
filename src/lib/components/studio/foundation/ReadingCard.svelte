<script lang="ts">
	import BookOpenText from '@lucide/svelte/icons/book-open-text';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { Origin } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { SECTIONS, fromSources, isSure, type Field } from './foundation.ts';

	/**
	 * What was read from the brand's material, at the top of a panel: from where, how sure, which
	 * parts the person should check, and, while the reading is unsure, the way to confirm it
	 * (`accept_finding` on the audit's "read, but not with certainty" finding).
	 */
	let {
		studio,
		origin,
		area,
		lines,
		note
	}: {
		studio: Studio;
		origin: Origin;
		area: 'strategy' | 'values';
		/** What the reading said, part by part; when empty, `note` is shown whole. */
		lines: { label: string; fields: Field[] }[];
		note?: string;
	} = $props();

	const findingId = $derived(`captured-unsure:${area}`);
	const unsure = $derived(studio.state.findings.find((finding) => finding.id === findingId));
	const accepted = $derived(!!unsure?.accepted || !!studio.state.draft?.accepted?.includes(findingId));
	const where = $derived(fromSources(origin.sources, studio.state.sources));
	const confirming = $derived(studio.isBusy('accept_finding'));

	async function confirm() {
		// The card then says "You confirmed this reading"; the tool's reply is for a model.
		if (await studio.act('accept_finding', { finding: findingId })) studio.notice = null;
	}
	const names = (fields: Field[]) => fields.map((field) => SECTIONS[field].title.toLowerCase()).join(', ');
</script>

<section
	class="grid gap-3 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm"
	aria-labelledby="{area}-reading-heading"
>
	<div class="flex flex-wrap items-start gap-4">
		<span class="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
			<BookOpenText class="size-5" aria-hidden="true" />
		</span>
		<div class="grid min-w-0 flex-1 gap-1">
			<h3 id="{area}-reading-heading" class="heading text-lg">
				{where ? `Read ${where}` : 'Read from the material'}
			</h3>
			{#if lines.length}
				<ul class="grid gap-0.5 text-sm">
					{#each lines as { label, fields } (label)}
						{#if fields.length}<li><span class="font-medium">{label}:</span> {names(fields)}</li>{/if}
					{/each}
				</ul>
			{:else if note}
				<p class="text-sm">{note}</p>
			{/if}
			<p class="text-xs text-muted-foreground">
				{Math.round(origin.confidence * 100)}% sure.
				{#if isSure(origin) || accepted}
					{accepted ? 'You confirmed this reading.' : 'Said outright, so it stands unless you change it.'}
				{:else}
					Parts were read between the lines: check them, correct what is off, and confirm the rest.
				{/if}
			</p>
		</div>
		{#if unsure && !accepted}
			<Button variant="outline" onclick={confirm} disabled={confirming} class="max-sm:w-full">
				{#if confirming}<LoaderCircle class="animate-spin motion-reduce:animate-none" />{:else}<Check />{/if}
				The reading is right
			</Button>
		{/if}
	</div>
</section>
