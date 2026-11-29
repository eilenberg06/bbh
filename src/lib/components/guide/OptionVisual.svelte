<script lang="ts">
	import type { Draft, Imagery, OptionStep, StepValue, Voice } from '#lib/brand.ts';
	import { bezier as curveOf, copyOf } from '#lib/components/brand/kit.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { specimenDraft } from '#lib/components/studio/steps/describe.ts';
	import type { Look } from '#lib/theme.ts';
	import { cn } from '#lib/utils.ts';

	/**
	 * One strong view of an option, small enough for a tile and drawn in the option's own look:
	 * colours as a piece of a page (the page, its text, the brand colour on a button, a card) with
	 * its key colours in a strip; type as the brand's headline and a line of text; corners, surfaces
	 * and motion as a small piece of interface (motion plays while the tile is hovered, focused or
	 * picked, and not at all with reduced motion); voice as a headline and a sentence; imagery as
	 * its style in words. Everything here is text and shapes: no control, since the tile is the
	 * control. The brand's own words carry its language.
	 */
	let {
		draft,
		step,
		value,
		look,
		mode,
		playing = false,
		class: className
	}: { draft: Draft; step: OptionStep; value: StepValue[OptionStep]; look: Look; mode: 'light' | 'dark'; playing?: boolean; class?: string } = $props();

	const words = $derived(copyOf(specimenDraft({ ...draft, chosen: { ...draft.chosen, [step]: value } })));
	const as = <S extends OptionStep>() => value as StepValue[S];
	const voice = $derived(step === 'voice' ? as<'voice'>() : null);
	const imagery = $derived(step === 'imagery' ? as<'imagery'>() : null);
	const motion = $derived(step === 'motion' ? as<'motion'>() : null);
	const curve = $derived.by(() => {
		if (!motion) return '';
		const [x1, y1, x2, y2] = curveOf(motion);
		return `M0,100 C${x1 * 100},${100 - y1 * 100} ${x2 * 100},${100 - y2 * 100} 100,0`;
	});
	const families = $derived(step === 'fonts' ? [...new Set([as<'fonts'>().heading.family, as<'fonts'>().body.family])].join(' · ') : '');
	const SWATCHES = ['bg-primary', 'bg-accent', 'bg-secondary', 'bg-foreground', 'bg-background'];
	/** Phrasing elements only: the view sits inside a button. */
	const block = 'block';
	const button =
		'inline-flex h-7 items-center rounded-[var(--radius-button,calc(var(--radius)*0.8))] bg-primary px-3 text-xs font-medium whitespace-nowrap text-primary-foreground shadow-xs';
</script>

<Theme {look} {mode} class={cn('flex h-full min-h-40 flex-col overflow-hidden bg-background text-foreground', className)} aria-hidden="true">
	{#if step === 'colors'}
		<span class="flex min-h-0 flex-1 flex-col gap-2 p-4" lang={draft.language}>
			<span class="flex shrink-0 items-center justify-between gap-2">
				<span class="heading truncate text-sm">{draft.name}</span>
				<span class="h-1.5 w-10 rounded-full bg-muted"></span>
			</span>
			<span class="heading line-clamp-2 shrink-0 text-lg/tight">{words.headline}</span>
			<span class="flex shrink-0 items-center gap-2">
				<span class={button}>{words.button}</span>
			</span>
			<span class="mt-auto {block} rounded-lg border-(length:--border-width) border-border bg-card p-2.5 text-card-foreground shadow-sm">
				<span class="flex items-center gap-2">
					<span class="size-6 shrink-0 rounded-md bg-accent"></span>
					<span class="line-clamp-1 text-xs text-muted-foreground">{words.body}</span>
				</span>
			</span>
		</span>
		<span class="flex h-7 shrink-0 border-t border-border">
			{#each SWATCHES as fill (fill)}<span class="flex-1 {fill}"></span>{/each}
		</span>
	{:else if step === 'fonts'}
		<span class="flex min-h-0 flex-1 flex-col gap-2 p-4" lang={draft.language}>
			<span class="heading line-clamp-3 shrink-0 text-2xl/tight">{words.headline}</span>
			<span class="line-clamp-3 text-sm/relaxed text-muted-foreground">{words.body}</span>
			<span class="mt-auto font-mono text-[11px] text-muted-foreground" lang="en">{families}</span>
		</span>
	{:else if step === 'roundness' || step === 'surface' || step === 'motion'}
		<span class="flex min-h-0 flex-1 flex-col justify-center gap-3 bg-muted/60 p-4">
			<span
				class={cn(
					'block rounded-xl border-(length:--border-width) border-border bg-card p-3 text-card-foreground shadow-md',
					step === 'motion' &&
						'translate-y-2 opacity-70 transition-[translate,opacity] group-hover/tile:translate-y-0 group-hover/tile:opacity-100 group-focus-visible/tile:translate-y-0 group-focus-visible/tile:opacity-100 motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none',
					step === 'motion' && playing && 'translate-y-0 opacity-100'
				)}
				lang={draft.language}
			>
				<span class="heading line-clamp-1 text-sm">{words.headline}</span>
				<span class="mt-2 flex items-center gap-2">
					<span class="h-7 min-w-0 flex-1 rounded-md border-(length:--border-width) border-input bg-background"></span>
					<span class={button}>{words.button}</span>
				</span>
			</span>
			{#if step === 'surface'}
				<span class="ms-6 block rounded-lg border-(length:--border-width) border-border bg-card p-2 shadow-sm">
					<span class="block h-2 w-2/3 rounded-full bg-muted"></span>
				</span>
			{:else if step === 'roundness'}
				<span class="flex items-center gap-2">
					<span class="h-5 rounded-full bg-secondary px-2 text-[11px] leading-5 text-secondary-foreground">{draft.name}</span>
					<span class="size-6 rounded-md bg-primary"></span>
					<span class="size-6 rounded-sm border-(length:--border-width) border-input"></span>
				</span>
			{:else if motion}
				<span class="flex items-center gap-3">
					<svg viewBox="-4 -34 108 140" class="h-10 w-8 shrink-0 overflow-visible">
						<path d={curve} fill="none" stroke="var(--primary)" stroke-width="6" stroke-linecap="round" />
					</svg>
					<span class="relative h-5 flex-1">
						<span class="absolute inset-x-0 top-1/2 h-px bg-border"></span>
						<span
							class={cn(
								'absolute top-0 left-0 size-5 rounded-full bg-primary transition-[left,translate] group-hover/tile:left-full group-hover/tile:-translate-x-full group-focus-visible/tile:left-full group-focus-visible/tile:-translate-x-full motion-reduce:transition-none',
								playing && 'left-full -translate-x-full'
							)}
						></span>
					</span>
					<span class="font-mono text-xs">{motion.duration}</span>
				</span>
			{/if}
		</span>
	{:else if voice}
		<span class="flex min-h-0 flex-1 flex-col gap-2 p-4" lang={draft.language}>
			<span class="heading line-clamp-3 shrink-0 text-xl/tight">{(voice as Voice).samples.headline}</span>
			<span class="line-clamp-3 text-sm/relaxed text-muted-foreground">{(voice as Voice).samples.body}</span>
			<span class="mt-auto"><span class={button}>{(voice as Voice).samples.button}</span></span>
		</span>
	{:else if imagery}
		<span class="flex min-h-0 flex-1 flex-col gap-3 p-4" lang={draft.language}>
			<span class="heading line-clamp-3 shrink-0 text-lg/snug">{(imagery as Imagery).summary}</span>
			<span class="mt-auto flex flex-wrap gap-1.5">
				{#each (imagery as Imagery).attributes.slice(0, 4) as attribute, index (index)}
					<span class="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">{attribute}</span>
				{/each}
			</span>
		</span>
	{/if}
</Theme>
