<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import WandSparkles from '@lucide/svelte/icons/wand-sparkles';
	import { AREAS, type DecisionArea } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { VIEW_NAMES, VIEWS, type View } from '#lib/studio.ts';
	import { adoptReadiness, adoptionLines } from './describe.ts';

	/**
	 * The step from collecting to the brand: `adopt_brand` turns what was read into decisions.
	 * Shown once something is collected; the button works once something is read, and afterwards
	 * the card says what adopting did, area by area, with the way on to the review.
	 */
	let { studio }: { studio: Studio } = $props();

	let result = $state<ReturnType<typeof adoptionLines> | null>(null);

	const readiness = $derived(adoptReadiness(studio.state.sources));
	const adopting = $derived(studio.isBusy('adopt_brand'));
	const draft = $derived(studio.state.draft);
	/** What is already in the brand from the material, for when the card is opened again later. */
	const captured = $derived(
		draft?.origins
			? AREAS.filter((area) => draft.origins?.[area]?.from === 'captured').map((area) => nameOf(area))
			: []
	);
	const open = $derived(studio.state.findings.filter((finding) => !draft?.accepted?.includes(finding.id)).length);

	function nameOf(area: string): string {
		return (VIEWS as readonly string[]).includes(area) ? VIEW_NAMES[area as View] : area;
	}

	async function adopt() {
		const reply = await studio.act('adopt_brand', {});
		result = reply ? adoptionLines(reply.text) : null;
	}

	const isArea = (area: string): area is DecisionArea => (AREAS as readonly string[]).includes(area);
</script>

<section
	class="grid gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm"
	aria-labelledby="adopt-heading"
>
	<div class="flex flex-wrap items-start gap-4">
		<span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
			<WandSparkles class="size-5" aria-hidden="true" />
		</span>
		<div class="min-w-0 flex-1">
			<h3 id="adopt-heading" class="heading text-lg">
				{captured.length ? 'Adopt what is new' : 'Turn the material into the brand'}
			</h3>
			<p class="text-sm text-muted-foreground">
				{#if captured.length}
					Already taken from the material: {captured.join(', ')}. Adopting again fills what is still open and leaves
					decisions alone.
				{:else}
					Colours, type, shape, voice and the logo are read from what was collected. What is clear is decided and marked
					as captured; what is unclear comes back as three options to choose from.
				{/if}
			</p>
			<p class="mt-1 text-xs text-muted-foreground">{readiness.why}</p>
		</div>
		<Button onclick={adopt} disabled={!readiness.ready || adopting} class="max-sm:w-full">
			{#if adopting}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Adopting…{:else}Adopt the brand{/if}
		</Button>
	</div>

	{#if result}
		<div class="grid gap-3 border-t border-border pt-4" role="status">
			<p class="text-sm font-medium">{result.title}</p>
			{#if result.lines.length}
				<ul class="grid gap-1.5">
					{#each result.lines as line, i (i)}
						<li class="flex gap-2 text-sm">
							<Check class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span>
								{#if line.area}<span class="font-medium">{isArea(line.area) ? nameOf(line.area) : line.area}:</span>{/if}
								{line.text}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			<div class="flex flex-wrap items-center gap-3">
				<Button variant="outline" onclick={() => studio.go('review')}>
					{open ? `Review ${open} open point${open === 1 ? '' : 's'}` : 'Review the brand'}<ArrowRight />
				</Button>
				<span class="text-xs text-muted-foreground">{studio.state.completeness}% complete</span>
			</div>
		</div>
	{/if}
</section>
