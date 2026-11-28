<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { Draft, Option, OptionStep } from '#lib/brand.ts';
	import type { Mode } from '#lib/components/brand/kit.ts';
	import Specimen from '#lib/components/brand/Specimen.svelte';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import type { Look } from '#lib/theme.ts';
	import { provenance } from './describe.ts';
	import Provenance from './Provenance.svelte';

	/**
	 * One option on the table, drawn whole in its own look (on top of what is decided so far): its
	 * letter, where it came from, its name and reason, the step's specimen, and the button that
	 * picks it (`choose`). The card spans three rows of the panel's grid, so side by side the
	 * specimens and the buttons start level whatever the length of the reasons.
	 */
	let {
		studio,
		draft,
		step,
		option,
		look,
		mode
	}: { studio: Studio; draft: Draft; step: OptionStep; option: Option; look: Look; mode: Mode } = $props();

	let picking = $state(false);
	const from = $derived(provenance(option.origin, studio.state.sources));
	const choosing = $derived(studio.isBusy('choose'));
	const uid = $props.id();

	async function pick() {
		picking = true;
		try {
			await studio.act('choose', { step, label: option.label });
		} finally {
			picking = false;
		}
	}
</script>

<article
	class="overflow-hidden rounded-xl border-(length:--border-width) border-border shadow-sm @4xl/steps:row-span-3 @4xl/steps:grid @4xl/steps:grid-rows-subgrid @4xl/steps:gap-y-0"
	aria-labelledby="{uid}-title"
>
	<Theme {look} {mode} class="h-full bg-background text-foreground @4xl/steps:row-span-3 @4xl/steps:grid @4xl/steps:grid-rows-subgrid @4xl/steps:gap-y-0">
		<header class="grid content-start gap-3 px-5 pt-5 pb-5">
			<p class="flex flex-wrap items-center gap-2">
				<span class="eyebrow inline-flex size-6 items-center justify-center rounded-full bg-foreground text-xs tracking-normal text-background" aria-hidden="true">
					{option.label}
				</span>
				<span class="eyebrow text-muted-foreground">Option {option.label}</span>
				<Provenance provenance={from} />
			</p>
			<h3 id="{uid}-title" class="heading text-2xl/[1.15] text-balance">{option.title}</h3>
			<p class="text-[15px]/6 text-pretty text-muted-foreground">{option.reason}</p>
			{#if from.captured}<Provenance provenance={from} detail />{/if}
		</header>
		<!-- The container is this row, not the card: a container cannot pass the shared rows on. -->
		<div class="@container border-t border-border px-5 pt-5 pb-6">
			<Specimen {draft} {step} value={option.value} {look} />
		</div>
		<footer class="border-t border-border bg-muted/40 px-5 py-4">
			<Button class="w-full" onclick={pick} disabled={choosing} aria-describedby="{uid}-title">
				{#if picking}
					<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Recording…
				{:else}
					<Check aria-hidden="true" />{from.captured ? `Use ${option.label}, as it is today` : `Choose ${option.label}`}
				{/if}
			</Button>
		</footer>
	</Theme>
</article>
