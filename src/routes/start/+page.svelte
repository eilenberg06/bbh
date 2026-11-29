<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Shapes from '@lucide/svelte/icons/shapes';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import ModeSwitch from '#lib/components/brand/ModeSwitch.svelte';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { ownMode, wearOnBody } from '#lib/components/studio/shell/frame.ts';
	import AddSources from '#lib/components/studio/sources/AddSources.svelte';
	import SourceList from '#lib/components/studio/sources/SourceList.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VISUAL_STEPS, lookSoFar } from '#lib/look-so-far.ts';
	import { Studio } from '#lib/studio/client.svelte.ts';
	import { fontFaceCss, fontsHref as fontsLink } from '#lib/theme.ts';
	import ContinueCard from './ContinueCard.svelte';
	import IdeaForm from './IdeaForm.svelte';
	import type { PageProps } from './$types';

	/**
	 * The way in, and the first thing a customer sees: two ways side by side. "We have a brand"
	 * collects its material as sources (read at once, shown live); "We have an idea" starts a fresh
	 * brand. Both go on in the guide, one question at a time, with the studio a link away. The page uses its own `Studio` object, so collecting works
	 * exactly as in the studio's Collect panel. It is neutral while there is nothing of the brand to
	 * dress it in; as soon as a source is read (the state's `preview`) or a part of the look is
	 * decided, it wears that, as the studio does: colours, faces, corners, and the mode the brand
	 * itself appears in unless the address names one.
	 */
	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	const studio = new Studio(data.state, 'collect');

	onMount(() => studio.listen());

	const hasSources = $derived(studio.state.sources.length > 0);

	const preview = $derived(studio.state.preview);
	const draft = $derived(studio.state.draft);
	/** Something of the brand's look is known: read from its material, or already decided. */
	const dressed = $derived(Boolean(preview) || VISUAL_STEPS.some((step) => draft?.chosen[step] !== undefined));
	const look = $derived(dressed ? lookSoFar(draft, preview?.look) : null);
	const asked = $derived(page.url.searchParams.get('mode'));
	const mode = $derived(asked === 'dark' || asked === 'light' ? asked : look ? ownMode(draft, preview) : data.mode);
	const fontsHref = $derived(look ? fontsLink([look]) : '');
	const faces = $derived(look ? fontFaceCss([look], at) : '');
	$effect(() => {
		if (look) return wearOnBody(look, mode);
	});

	const FRESH_STEPS = [
		['Strategy and values', 'Who it is for and what it stands for, in your words.'],
		['The look', 'Typography, colour, roundness, surface and motion: three options at every step.'],
		['Voice and imagery', 'How it speaks and what its pictures look like.'],
		['A logo', 'Drawn, reviewed and animated, then everything as a brand kit.']
	] as const;
</script>

<svelte:head>
	<title>Start a brand</title>
	<meta name="description" content="Bring the brand you have, or just the idea, and leave with a complete design system." />
	{#if fontsHref}
		<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
		<link rel="stylesheet" href={fontsHref} />
	{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

{#snippet content()}
	<header class="border-b border-border">
		<div class="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
			<a href={at('/start')} class="flex items-center gap-2 text-sm font-semibold">
				<span class="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground">
					<Shapes class="size-4" aria-hidden="true" />
				</span>
				Brand studio
			</a>
			<div class="ms-auto flex items-center gap-2">
				<ModeSwitch {mode} />
				<Button variant="ghost" size="sm" href={at('/studio')}>Open the studio</Button>
			</div>
		</div>
	</header>

	<main class="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 pt-12 pb-24 sm:px-6 sm:pt-20">
		<section class="grid max-w-3xl gap-5">
			<p class="eyebrow text-muted-foreground">Start here</p>
			<h1 class="heading text-4xl leading-[1.05] tracking-tight sm:text-6xl">Bring the brand you have. Or just the idea.</h1>
			<p class="max-w-2xl text-lg text-muted-foreground">
				Either way you end with a complete design system: colours, type, shape, voice and a logo, a brand kit to share,
				and the files and components to build with.
			</p>
		</section>

		<ContinueCard {studio} {mode} />

		<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
			<section
				class="grid min-w-0 grid-cols-1 gap-6 rounded-2xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-7"
				aria-labelledby="way-brand"
			>
				<div class="grid gap-2">
					<p class="eyebrow text-muted-foreground">01 · An existing brand</p>
					<h2 id="way-brand" class="heading text-2xl tracking-tight sm:text-3xl">We have a brand</h2>
					<p class="text-sm text-muted-foreground">
						Give us what exists: the website, guidelines, logo files, photos, films, fonts, social profiles. We read
						each one and turn it into decisions you can check and change.
					</p>
				</div>

				<AddSources {studio} idPrefix="start" />

				{#if hasSources}
					<SourceList {studio} limit={4} />
				{/if}

				<div class="flex flex-wrap items-center gap-3 border-t border-border pt-5">
					<Button size="lg" href={at('/guide')} disabled={!hasSources} class="w-full sm:w-fit">
						Continue, one step at a time<ArrowRight />
					</Button>
					<p class="text-xs text-muted-foreground">
						{hasSources ? 'Reading goes on while you continue,' : 'Add at least one thing to continue,'}
						<a class="underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring" href={at('/studio?view=collect')}
							>or work in the studio</a
						>.
					</p>
				</div>
			</section>

			<section
				class="grid min-w-0 grid-cols-1 gap-6 rounded-2xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-7"
				aria-labelledby="way-idea"
			>
				<div class="grid gap-2">
					<p class="eyebrow text-muted-foreground">02 · A fresh idea</p>
					<h2 id="way-idea" class="heading text-2xl tracking-tight sm:text-3xl">We have an idea</h2>
					<p class="text-sm text-muted-foreground">
						No logo, no colours yet. Tell us the idea and the studio leads you through the brand one step at a time.
					</p>
				</div>

				<IdeaForm {studio} known={data.name} />

				<div class="grid gap-3 border-t border-border pt-5">
					<p class="eyebrow flex items-center gap-1.5 text-muted-foreground">
						<Lightbulb class="size-3.5" aria-hidden="true" />What comes after
					</p>
					<ol class="grid gap-3">
						{#each FRESH_STEPS as [title, text], i (title)}
							<li class="flex gap-3">
								<span
									class="grid size-6 shrink-0 place-items-center rounded-full border-(length:--border-width) border-border text-xs font-medium tabular-nums text-muted-foreground"
									>{i + 1}</span
								>
								<span class="text-sm"><span class="font-medium">{title}.</span> <span class="text-muted-foreground">{text}</span></span>
							</li>
						{/each}
					</ol>
				</div>
			</section>
		</div>
	</main>
{/snippet}

{#if look}
	<!-- Once something of the brand's look is known, the page wears it; `<body>` follows through `wearOnBody`. -->
	<Theme {look} {mode} class="min-h-screen">{@render content()}</Theme>
{:else}
	<div class={['chrome min-h-screen bg-background text-foreground', mode]}>{@render content()}</div>
{/if}
