<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import type { ShownLogo } from '#lib/studio/logo.ts';
	import { lookOf } from '#lib/theme.ts';
	import Backdrops from './logo/Backdrops.svelte';
	import Ideas from './logo/Ideas.svelte';
	import LogoCard from './logo/LogoCard.svelte';
	import OwnLogo from './logo/OwnLogo.svelte';
	import Provenance from './logo/Provenance.svelte';
	import { elapsed, failedLine, imported, serviceDown } from './logo/describe.ts';
	import { work } from './logo/work.svelte.ts';

	/**
	 * The studio's Logo panel: the logo work on screen. The brand's logo and where it came from at
	 * the top; then the ideas (from the agent, or the person's own), drawn only when picked; every
	 * logo on the board large with its review, "this is the one" and its animation; and, for a
	 * brand that has a logo, the way to upload and adopt it. Drawings run in the background, so the
	 * rest of the panel and the studio stay usable while one is made. Drawings that did not come
	 * out get no card each: one line says so in plain words, with a way to try the last one again.
	 */
	let { studio }: { studio: Studio } = $props();

	const draft = $derived(studio.state.draft);
	const look = $derived(lookOf(draft));
	const logos = $derived(studio.state.board.logos);
	const chosenN = $derived(draft?.chosen.logo);
	const chosen = $derived(logos.find((logo) => logo.n === chosenN && logo.drawn && logo.url));
	const placed = $derived(work.placed(logos));
	/** On the board but never drawn: the service failed. Not cards of their own. */
	const failed = $derived(logos.filter((logo) => !logo.drawn && logo.failed && !placed.byLogo.has(logo.n) && logo.n !== chosenN));
	const shown = $derived(logos.filter((logo) => !failed.includes(logo)));
	const lastFailed = $derived(failed.at(-1));
	/** With the drawing service down, drawing the same again would not help now; a stylised mark does not need it. */
	const instead = $derived(lastFailed && serviceDown(lastFailed.failed) ? (lastFailed.stylised ? null : 'stylised') : 'again');
	const existing = $derived(draft?.path === 'existing');
</script>

<div class="grid min-w-0 grid-cols-1 gap-8">
	<header class="grid gap-1">
		<p class="eyebrow text-muted-foreground">Logo</p>
		<h2 class="heading text-2xl sm:text-3xl">{chosen ? `The logo of ${draft?.name}` : 'The logo'}</h2>
		<p class="max-w-2xl text-sm text-muted-foreground">
			{#if existing}
				A brand that has a logo brings it along: upload it and adopt it. Or draw a new one: pick an idea, look at the
				drawing on light, dark and the brand colour, and choose the one.
			{:else}
				Ideas first: pick one and it is drawn. Look at each drawing on light, dark and the brand colour, choose the one,
				and give it an animation if you like.
			{/if}
		</p>
	</header>

	{#if !draft}
		<div class="grid justify-items-start gap-3 rounded-lg border-(length:--border-width) border-dashed border-border p-6">
			<p class="text-sm text-muted-foreground">
				There is no brand yet. Start one by collecting what the brand already has, or from an idea; the logo comes after.
			</p>
			<Button variant="outline" onclick={() => studio.go('collect')}>Go to Collect<ArrowRight /></Button>
		</div>
	{:else}
		<section
			class="grid min-w-0 gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5"
			aria-labelledby="chosen-logo-heading"
		>
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h3 id="chosen-logo-heading" class="eyebrow text-muted-foreground">The brand’s logo</h3>
				{#if chosen}<span class="text-xs text-muted-foreground">Logo {chosen.n} · {chosen.subject}</span>{/if}
			</div>
			{#if chosen && chosen.url}
				<Backdrops
					src={at(chosen.url)}
					alt="The logo of {draft.name}: {chosen.subject}"
					{look}
					name={imported(chosen) ? undefined : draft.name}
					size="sm"
					grounds={chosen as ShownLogo}
				/>
			{:else if chosenN !== undefined}
				<p class="text-sm text-muted-foreground">Logo {chosenN} is on record, but its drawing is not on the board any more. Choose another below.</p>
			{:else}
				<p class="text-sm text-muted-foreground">
					None chosen yet. {logos.some((logo) => logo.drawn)
						? 'Press “This is the one” on the logo you want.'
						: existing
							? 'Upload the brand’s logo below, or draw one from an idea.'
							: 'Draw one from an idea below, then choose it.'}
				</p>
			{/if}
			<Provenance {studio} />
		</section>

		{#if existing}
			<OwnLogo {studio} />
		{/if}

		<Ideas {studio} name={draft.name} />

		{#if logos.length || placed.waiting.length}
			<section class="grid min-w-0 gap-4" aria-labelledby="board-heading">
				<h3 id="board-heading" class="eyebrow text-muted-foreground">
					Drawn so far{shown.length ? ` · ${shown.filter((logo) => logo.drawn).length}` : ''}
				</h3>
				{#if lastFailed}
					<div class="flex flex-wrap items-center gap-3 rounded-lg border-(length:--border-width) border-border px-4 py-3 text-sm" role="status">
						<p class="min-w-0 flex-1 text-muted-foreground">{failedLine(failed)}</p>
						{#if instead}
							<Button
								variant="outline"
								size="sm"
								disabled={work.isDrawing(lastFailed.subject)}
								onclick={() => work.draw(studio, { name: lastFailed.name, subject: lastFailed.subject, stylised: instead === 'stylised' || lastFailed.stylised })}
							>
								<RefreshCw />{instead === 'stylised' ? 'Draw it as a stylised mark' : 'Draw it again'}
							</Button>
						{/if}
					</div>
				{/if}
				{#each shown as logo (logo.n)}
					<LogoCard {studio} {logo} {look} chosen={logo.n === chosenN} drawing={placed.byLogo.get(logo.n)} />
				{/each}
				{#each placed.waiting as drawing (drawing.id)}
					<div class="flex items-center gap-3 rounded-xl border-(length:--border-width) border-dashed border-border p-5 text-sm" role="status">
						<LoaderCircle class="size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
						<p class="min-w-0">
							<span class="font-medium">Starting “{drawing.subject}”</span>
							<span class="text-muted-foreground">· {elapsed((work.now - drawing.since) / 1000)}</span>
						</p>
					</div>
				{/each}
			</section>
		{/if}

		{#if !existing}
			<details class="group rounded-lg border-(length:--border-width) border-border px-4 py-3">
				<summary class="cursor-pointer text-sm font-medium">The brand already has a logo?</summary>
				<div class="pt-4"><OwnLogo {studio} /></div>
			</details>
		{/if}
	{/if}
</div>
