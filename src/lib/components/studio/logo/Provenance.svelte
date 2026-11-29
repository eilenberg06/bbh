<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import CircleExclamationPoint from '@lucide/svelte/icons/circle-exclamation-point';
	import { at } from '#lib/at.ts';
	import { CONFIDENT } from '#lib/brand.ts';
	import { KIND_NAMES, SEVERITY_RANK } from '#lib/audit.ts';
	import { filePreview } from '#lib/components/studio/sources/describe.ts';
	import { SOURCE_NAMES } from '#lib/intake.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { confidenceWord, severityWord } from './describe.ts';

	/**
	 * Where the brand's logo came from and what the audit says about it. A logo adopted from the
	 * brand's material (origin `captured`) names the sources it was read from, with the file, and
	 * how sure the reading is; the audit's open findings on the logo follow, each with a link to
	 * the review, where their ways out are.
	 */
	let { studio }: { studio: Studio } = $props();

	const draft = $derived(studio.state.draft);
	const origin = $derived(draft?.origins?.logo);
	const from = $derived(
		(origin?.sources ?? []).map((id) => ({ id, source: studio.state.sources.find((source) => source.id === id) }))
	);
	const findings = $derived(
		studio.state.findings
			.filter((finding) => finding.area === 'logo' && !finding.accepted && !draft?.accepted?.includes(finding.id))
			.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
	);
	const accepted = $derived(
		studio.state.findings.filter((finding) => finding.area === 'logo' && (finding.accepted || draft?.accepted?.includes(finding.id))).length
	);

	function toReview(event: MouseEvent) {
		// A plain click stays in the studio; a click that opens a new tab follows the address.
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		studio.go('review');
	}
</script>

{#if origin || findings.length || accepted}
	<div class="grid gap-4">
		{#if origin}
			<div class="grid gap-2">
				<h4 class="text-sm font-medium">Where it came from</h4>
				{#if origin.from === 'captured'}
					<p class="text-sm">
						Adopted from the brand’s own material{origin.note ? `: ${origin.note}` : '.'}
						<span class="text-muted-foreground">
							The reading is {confidenceWord(origin.confidence, CONFIDENT)} ({Math.round(origin.confidence * 100)}%){origin.confidence < CONFIDENT ? ', so the review asks you to confirm it' : ''}.
						</span>
					</p>
					{#if from.length}
						<ul class="flex flex-wrap gap-2">
							{#each from as { id, source } (id)}
								{@const preview = source && filePreview(source)}
								<li class="flex min-w-0 items-center gap-2 rounded-md border-(length:--border-width) border-border px-2 py-1.5 text-sm">
									{#if preview}
										<img src={at(preview)} alt="" class="size-6 shrink-0 object-contain" />
									{/if}
									{#if source}
										<span class="min-w-0 truncate" title={source.name}>{source.name}</span>
										<span class="text-xs text-muted-foreground">{SOURCE_NAMES[source.kind]}</span>
										{#if preview}
											<a class="text-xs underline-offset-2 hover:underline" href={at(preview)} target="_blank" rel="noopener noreferrer">Open the file</a>
										{/if}
									{:else}
										<span class="text-muted-foreground">A source that has since been removed</span>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				{:else if origin.from === 'person'}
					<p class="text-sm">Given by you{origin.note ? `: ${origin.note}` : '.'}</p>
				{:else}
					<p class="text-sm">Drawn here from an idea and picked by you.</p>
				{/if}
			</div>
		{/if}

		{#if findings.length}
			<div class="grid gap-2">
				<h4 class="text-sm font-medium">What the review says</h4>
				<ul class="grid gap-2">
					{#each findings as finding (finding.id)}
						<li class="flex gap-2 rounded-md border-(length:--border-width) border-border p-3 text-sm">
							<CircleExclamationPoint
								class={['mt-0.5 size-4 shrink-0', finding.severity === 'blocker' ? 'text-destructive' : 'text-muted-foreground']}
								aria-hidden="true"
							/>
							<div class="grid min-w-0 gap-1">
								<p>
									<span class="font-medium">{finding.title}</span>
									<span class="text-xs text-muted-foreground">· {KIND_NAMES[finding.kind]} · {severityWord(finding.severity)}</span>
								</p>
								{#if finding.detail}<p class="text-muted-foreground">{finding.detail}</p>{/if}
								{#if finding.alternatives?.length}
									<p class="text-xs text-muted-foreground">
										{finding.alternatives.length === 1 ? 'One way out' : `${finding.alternatives.length} ways out`} in the review.
									</p>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
				<a
					href={at('/studio?view=review')}
					onclick={toReview}
					class="inline-flex w-fit items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
				>
					Go to the review<ArrowRight class="size-4" aria-hidden="true" />
				</a>
			</div>
		{:else if accepted}
			<p class="text-xs text-muted-foreground">
				The review has nothing open on the logo ({accepted} point{accepted === 1 ? '' : 's'} accepted as {accepted === 1 ? 'it is' : 'they are'}).
			</p>
		{/if}
	</div>
{/if}
