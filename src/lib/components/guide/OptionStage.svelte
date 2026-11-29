<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { at } from '#lib/at.ts';
	import type { Draft, Option, OptionStep } from '#lib/brand.ts';
	import Specimen from '#lib/components/brand/Specimen.svelte';
	import Theme from '#lib/components/brand/Theme.svelte';
	import Frame from '#lib/components/kit/applications/Frame.svelte';
	import Piece from '#lib/components/kit/applications/Piece.svelte';
	import { applicationOf, picturesOf, wordsOf, type Brand } from '#lib/components/kit/applications/applications.ts';
	import { typeScale } from '#lib/components/kit/typography/scale.ts';
	import { provenance, specimenDraft } from '#lib/components/studio/steps/describe.ts';
	import Provenance from '#lib/components/studio/steps/Provenance.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Source } from '#lib/intake.ts';
	import type { Look } from '#lib/theme.ts';
	import { pieceFor } from './screens.ts';

	/**
	 * One option drawn large in its own look, on top of what the brand has so far: its letter, name
	 * and reason, where it came from when it was read from the material, the step's specimen in
	 * full, and one piece of the brand at work (a landing page, an app screen or a post) as it
	 * would be with this option. The same stage shows a decision when there is nothing to pick.
	 */
	let {
		draft,
		sources,
		step,
		option,
		look,
		mode,
		picking = false,
		disabled = false,
		onpick,
		class: className
	}: {
		draft: Draft;
		sources: Source[];
		step: OptionStep;
		/** The option, or the decision as one (without a letter). */
		option: Omit<Option, 'label'> & { label?: string };
		look: Look;
		mode: 'light' | 'dark';
		/** This option is being recorded right now. */
		picking?: boolean;
		disabled?: boolean;
		/** Without it the stage only shows. From 1024 px its button is on the stage; below, the screen has one for the option in view. */
		onpick?: () => void;
		class?: string;
	} = $props();

	const uid = $props.id();
	const from = $derived(provenance(option.origin, sources));
	/** The brand as it would be with this option, for the specimen's words and the piece. */
	const withOption = $derived<Draft>({ ...draft, chosen: { ...draft.chosen, [step]: option.value } });
	const app = $derived(applicationOf(pieceFor(step))!);
	const brand = $derived<Brand>({
		name: draft.name,
		words: wordsOf(specimenDraft(withOption), sources),
		// Without the logo pack's files the name stands in the logo's place, in the option's own heading face.
		logos: null,
		pictures: draft.path === 'existing' ? picturesOf(sources, at).slice(0, 4) : [],
		scale: typeScale(look.fonts),
		look,
		mode
	});
</script>

<article data-guide-stage class={['min-w-0 overflow-hidden rounded-xl border-(length:--border-width) border-border shadow-sm', className]} aria-labelledby="{uid}-title">
	<Theme {look} {mode} class="flex h-full flex-col bg-background text-foreground">
		<header class="grid content-start gap-3 p-5 sm:p-6">
			<p class="flex flex-wrap items-center gap-2">
				{#if option.label}
					<span class="eyebrow inline-flex size-7 items-center justify-center rounded-full bg-foreground text-sm tracking-normal text-background" aria-hidden="true">{option.label}</span>
					<span class="eyebrow text-muted-foreground">Option {option.label}</span>
				{:else}
					<span class="eyebrow text-muted-foreground">Decided</span>
				{/if}
				{#if from.captured || from.badge === 'Your own'}<Provenance provenance={from} />{/if}
			</p>
			<h2 id="{uid}-title" class="heading text-2xl/[1.15] text-balance break-words sm:text-3xl/[1.1]">{option.title}</h2>
			<p class="text-[15px]/6 text-pretty break-words text-muted-foreground">{option.reason}</p>
			{#if from.captured}<Provenance provenance={from} detail />{/if}
		</header>

		<div class="@container border-t border-border p-5 sm:p-6" lang={draft.language}>
			<Specimen draft={specimenDraft(withOption)} {step} value={option.value} {look} detail={step === 'colors'} />
		</div>

		<div class="grid flex-1 content-start gap-2 border-t border-border bg-muted/40 p-5 sm:p-6">
			<p class="eyebrow text-muted-foreground">{app.title}, as it would look</p>
			<Frame {app} label="{app.title} of {draft.name} with {option.label ? `option ${option.label}` : 'the decision'}: {option.title}">
				<div lang={draft.language} class="contents"><Piece name={app.name} {brand} /></div>
			</Frame>
		</div>

		{#if onpick}
			<footer class="border-t border-border p-4 max-lg:hidden">
				<Button class="w-full" size="lg" onclick={onpick} {disabled} aria-describedby="{uid}-title">
					{#if picking}
						<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Recording…
					{:else}
						<Check aria-hidden="true" />{from.captured ? `Use ${option.label}, as it is today` : `Choose ${option.label}`}
					{/if}
				</Button>
			</footer>
		{/if}
	</Theme>
</article>
