<script lang="ts" module>
	export const section = { id: 'blocks', title: 'Blocks', order: 60 };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import type { Draft } from '#lib/brand.ts';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import EmptyState from '#lib/components/kit/blocks/EmptyState.svelte';
	import FeatureGrid from '#lib/components/kit/blocks/FeatureGrid.svelte';
	import Footer from '#lib/components/kit/blocks/Footer.svelte';
	import Hero from '#lib/components/kit/blocks/Hero.svelte';
	import PricingCard from '#lib/components/kit/blocks/PricingCard.svelte';
	import SignIn from '#lib/components/kit/blocks/SignIn.svelte';
	import Statistics from '#lib/components/kit/blocks/Statistics.svelte';
	import Testimonial from '#lib/components/kit/blocks/Testimonial.svelte';
	import { blockContent, figureTexts, figuresIn } from '#lib/components/kit/blocks/content.ts';
	import { onDarkLogo } from '#lib/components/kit/shell/nav.ts';
	import type { ExportEntry } from '#lib/exports.ts';

	/**
	 * The kitchen sink's blocks: whole pieces of the brand's site built from the components above
	 * (hero, feature grid, pricing, sign-in, statistics, testimonial, empty state, footer). They are
	 * where a design system shows whether it holds together. Each is set in the brand's words and
	 * shows its real logo, never a stand-in; the hero, feature grid, pricing card, sign-in and
	 * footer are the blocks the React export ships, with the same names and words.
	 *
	 * A section gets the name and the copy. The values, the strategy and the logo are read from the
	 * kit's page data when it is there (`data.draft`, `data.logo`, `data.exports` of the kit
	 * layout), so the blocks are complete on the kit and still render with the copy alone.
	 */
	let { name, copy }: { name: string; copy: Copy } = $props();

	type KitData = { draft?: Draft | null; logo?: string | null; exports?: ExportEntry[] };
	const data = $derived((page.data ?? {}) as KitData);
	// Only the brand these words are of: a page that shows another brand's section keeps to the copy.
	const draft = $derived(data.draft?.name === name ? data.draft : null);
	const content = $derived(blockContent(name, copy, draft, draft && { light: data.logo, dark: onDarkLogo(data.exports ?? []) }));
	const hasNumbers = $derived(figuresIn(figureTexts(content)).length >= 2);
</script>

{#snippet heading(title: string, note: string, react?: string)}
	<div class="grid gap-1">
		<h3 class="heading text-lg">{title}</h3>
		<p class="max-w-2xl text-sm text-pretty text-muted-foreground">
			{note}
			{#if react}In the React export: <code class="font-mono text-xs text-foreground">{react}</code>.{/if}
		</p>
	</div>
{/snippet}

{#snippet missing(text: string)}
	<p class="rounded-lg border-(length:--border-width) border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{text}</p>
{/snippet}

<!-- A page: what a block sits on, framed, so each reads as a piece of the brand's site. -->
{#snippet frame(body: Snippet, tone: 'page' | 'muted' = 'page')}
	<div class={['min-w-0 overflow-hidden rounded-xl border-(length:--border-width) border-border shadow-sm', tone === 'muted' ? 'bg-muted/40' : 'bg-background']}>
		{@render body()}
	</div>
{/snippet}

<div class="@container grid grid-cols-1 gap-12">
	<!-- Hero -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading('Hero', 'The opening of a landing page: the bar with the logo, the headline at full size, the paragraph and the one action that matters.', 'brand-hero')}
		{#snippet hero()}<Hero {content} level={4} />{/snippet}
		{@render frame(hero)}
	</div>

	<!-- Feature grid -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading('Feature grid', 'What the brand stands for, under its purpose: each value with what it means and its keywords. Pass features of a product instead and it keeps the same form.', 'brand-feature-grid')}
		{#if content.values.length}
			{#snippet features()}<FeatureGrid {content} level={4} />{/snippet}
			{@render frame(features)}
		{:else}
			{@render missing('Shows the values once they are decided.')}
		{/if}
	</div>

	<!-- Pricing -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading('Pricing card', 'One plan or product: what it is, the price and what it includes, with the call to action. The kit knows no prices, so the second card shows where one goes with an example.', 'brand-pricing-card')}
		{#snippet pricing()}
			<div class="@container p-5 @2xl:p-8">
				<div class="grid grid-cols-1 items-stretch gap-5 @2xl:grid-cols-2">
					<div class="grid min-w-0 content-start gap-2">
						<p class="eyebrow text-muted-foreground">Plain, as it comes</p>
						<PricingCard {content} level={4} class="h-full" />
					</div>
					<div class="grid min-w-0 content-start gap-2">
						<p class="eyebrow text-muted-foreground">Highlighted, with an example price</p>
						<PricingCard {content} level={4} highlighted badge="Most chosen" price="€49" period="per month" class="h-full" />
					</div>
				</div>
			</div>
		{/snippet}
		{@render frame(pricing, 'muted')}
	</div>

	<!-- Sign in -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading('Sign in', 'A real form: labels, the browser’s autofill, errors in words under the field. Try it; it sends nothing.', 'brand-sign-in')}
		{#snippet signIn()}
			<div class="grid place-items-center px-5 py-10 @2xl:py-14">
				<SignIn {content} level={4} class="max-w-sm" />
			</div>
		{/snippet}
		{@render frame(signIn, 'muted')}
	</div>

	<!-- Statistics -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading(
			'Statistics',
			hasNumbers
				? 'Large figures, each with the sentence it comes from. Every number here is one the brand’s own words state.'
				: 'Large figures, each with the sentence it comes from. The brand’s words state no numbers yet, so the band shows its first values instead of inventing any.'
		)}
		{#if hasNumbers || content.values.length}
			{#snippet statistics()}<Statistics {content} level={4} />{/snippet}
			{@render frame(statistics)}
		{:else}
			{@render missing('Shows the figures the brand’s words state, or its values once they are decided.')}
		{/if}
	</div>

	<!-- Testimonial -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading('Testimonial', 'One quotation, large, with who said it. It is made for a customer’s words; the kit has none and invents no one, so it quotes the brand itself.')}
		{#snippet testimonial()}<Testimonial {content} />{/snippet}
		{@render frame(testimonial)}
	</div>

	<!-- Empty states -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading('Empty state', 'What a screen shows when there is nothing yet, and when a search finds nothing: what goes here, and the way on.')}
		<div class="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
			{#snippet start()}<EmptyState {content} level={4} />{/snippet}
			{#snippet search()}<EmptyState {content} kind="search" level={4} />{/snippet}
			{@render frame(start)}
			{@render frame(search)}
		</div>
	</div>

	<!-- Footer -->
	<div class="grid grid-cols-1 gap-4">
		{@render heading('Footer', 'The foot of every page: the logo, the purpose in a sentence, the links in groups, a form to stay in touch, the copyright line.', 'brand-footer')}
		{#snippet footer()}<Footer {content} level={4} />{/snippet}
		{@render frame(footer)}
	</div>
</div>
