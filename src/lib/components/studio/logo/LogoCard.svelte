<script lang="ts">
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import type { ShownLogo } from '#lib/studio/logo.ts';
	import type { Look } from '#lib/theme.ts';
	import Animations from './Animations.svelte';
	import Backdrops from './Backdrops.svelte';
	import Verdicts from './Verdicts.svelte';
	import { elapsed, imported, logoStatus, reviewLine, serviceDown } from './describe.ts';
	import { work, type Drawing } from './work.svelte.ts';

	/**
	 * One logo on the board, large: on light, dark and the brand colour, with what the reviewer said
	 * about each drawing, "this is the one" (`choose_logo`), and its animation. While it is being
	 * drawn the card says so (with the time it has taken, when this page started it); a drawing that
	 * failed says why, as the server recorded it, and can be drawn again as a new logo.
	 */
	let {
		studio,
		logo,
		look,
		chosen,
		drawing
	}: { studio: Studio; logo: ShownLogo; look: Look; chosen: boolean; drawing?: Drawing } = $props();

	const review = $derived(reviewLine(logo));
	const fromMaterial = $derived(imported(logo));
	const status = $derived(logoStatus(logo, work.failedDrawings[logo.n]));
	const hasBrand = $derived(Boolean(studio.state.draft));
	const choosing = $derived(studio.isBusy('choose_logo'));
	let animating = $state(false);
	const showAnimation = $derived(chosen || animating || logo.animationIdeas.length > 0 || logo.animations.length > 0);
</script>

<article
	class={[
		'grid min-w-0 gap-4 rounded-xl border-(length:--border-width) bg-card p-4 text-card-foreground shadow-sm sm:p-5',
		chosen ? 'border-primary' : 'border-border'
	]}
	aria-labelledby="logo-{logo.n}-title"
	aria-busy={status.status === 'drawing'}
>
	<header class="flex flex-wrap items-start gap-3">
		<div class="min-w-0 flex-1">
			<p class="eyebrow text-muted-foreground">
				Logo {logo.n} · {fromMaterial ? 'From the material' : logo.stylised ? 'Stylised mark' : 'Drawing'}
			</p>
			<h3 id="logo-{logo.n}-title" class="heading text-lg break-words">{logo.subject}</h3>
		</div>
		{#if chosen}
			<span class="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
				<BadgeCheck class="size-3.5" aria-hidden="true" />The brand’s logo
			</span>
		{:else if logo.drawn && logo.url}
			<Button
				size="sm"
				disabled={!hasBrand || choosing}
				title={hasBrand ? undefined : 'Start a brand first'}
				onclick={() => studio.act('choose_logo', { logo: logo.n })}>This is the one</Button
			>
		{/if}
	</header>

	{#if status.status === 'drawn' && logo.url}
		<Backdrops src={at(logo.url)} alt="Logo {logo.n}: {logo.subject}" {look} name={fromMaterial ? undefined : logo.name} grounds={logo} />

		<div class="grid gap-2">
			<p class="text-sm">
				<span class="font-medium">{review.title}.</span>
				{#if review.tone === 'unreviewed' && !fromMaterial}
					The reviewer needs a model; this drawing was kept as it came out. Look at it yourself.
				{/if}
			</p>
			{#if logo.attempts.length}
				<details class="group rounded-md border-(length:--border-width) border-border px-3 py-2">
					<summary class="cursor-pointer text-sm text-muted-foreground transition-colors hover:text-foreground">
						What the reviewer said about {logo.attempts.length === 1 ? 'the drawing' : `each of the ${logo.attempts.length} drawings`}
					</summary>
					<div class="pt-3"><Verdicts attempts={logo.attempts} /></div>
				</details>
			{/if}
		</div>

		{#if showAnimation}
			<div class="border-t border-border pt-4">
				<Animations {studio} {logo} {look} />
			</div>
		{:else}
			<div>
				<Button variant="outline" size="sm" onclick={() => (animating = true)}>Plan an animation</Button>
			</div>
		{/if}
	{:else if status.status === 'drawing'}
		<div
			class="grid aspect-[3/1] min-h-32 place-items-center rounded-lg border-(length:--border-width) border-dashed border-border bg-muted/40 p-6 text-center"
			role="status"
		>
			<div class="grid justify-items-center gap-2">
				<LoaderCircle class="size-6 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
				<p class="text-sm font-medium">Being drawn{drawing ? ` · ${elapsed((work.now - drawing.since) / 1000)}` : ''}</p>
				<p class="max-w-md text-xs text-muted-foreground">
					{logo.stylised ? 'The designer draws the mark' : 'The drawing model draws it'}, then the reviewer checks it and
					has it redrawn if needed, up to three times. This takes seconds to a few minutes; you can go on meanwhile.
				</p>
			</div>
		</div>
	{:else if status.status === 'failed'}
		{@const down = serviceDown(logo.failed ?? work.failedDrawings[logo.n])}
		<div class="flex flex-wrap items-center gap-3 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
			<p class="min-w-0 flex-1">{status.why}</p>
			{#if !(down && logo.stylised)}
				<Button
					variant="outline"
					size="sm"
					disabled={!hasBrand || work.isDrawing(logo.subject)}
					onclick={() => work.draw(studio, { name: logo.name, subject: logo.subject, stylised: down || logo.stylised })}
				>
					<RefreshCw />{down ? 'Draw it as a stylised mark' : 'Draw again'}
				</Button>
			{/if}
		</div>
	{/if}
</article>
