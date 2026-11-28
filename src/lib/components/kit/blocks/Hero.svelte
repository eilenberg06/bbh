<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';
	import BrandSign from './BrandSign.svelte';
	import { NOWHERE, nowhere, tag, type BlockContent, type Level } from './content.ts';

	/**
	 * The opening of a landing page in the brand's own words: the site's bar with the logo, a line
	 * of its values, the headline at full size, the paragraph and the call to action. The same
	 * block as `brand-hero` in the React export; on a wide frame the first values stand beside it.
	 */
	let { content, level = 2, class: className }: { content: BlockContent; level?: Level; class?: string } = $props();

	const LINKS = ['Story', 'How it works', 'Contact'];
	const beside = $derived(content.values.slice(0, 3));
</script>

<section class={cn('@container bg-background text-foreground', className)}>
	<header class="flex items-center justify-between gap-4 border-b border-border px-5 py-3 @2xl:px-10">
		<a href={NOWHERE} onclick={nowhere} class="min-w-0 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
			<BrandSign name={content.name} logo={content.logo} size="sm" />
		</a>
		<div class="flex shrink-0 items-center gap-6">
			<nav aria-label="{content.name}, main" class="hidden @2xl:block">
				<ul class="flex gap-6 text-sm text-muted-foreground">
					{#each LINKS as link (link)}
						<li><a href={NOWHERE} onclick={nowhere} class="rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">{link}</a></li>
					{/each}
				</ul>
			</nav>
			<Button size="sm" variant="outline">Sign in</Button>
		</div>
	</header>

	<div class={cn('grid grid-cols-1 gap-12 px-5 py-14 @2xl:px-10 @2xl:py-20', beside.length && '@4xl:grid-cols-[minmax(0,1fr)_17rem] @4xl:items-end')}>
		<div class="flex min-w-0 flex-col items-start gap-6">
			{#if content.eyebrow}<Badge variant="secondary">{content.eyebrow}</Badge>{/if}
			<svelte:element this={tag(level)} class="heading max-w-[20ch] text-4xl/[1.05] tracking-tight @xl:text-5xl/[1.04] @4xl:text-6xl/[1.02]">
				{content.headline}
			</svelte:element>
			{#if content.body}
				<p class="max-w-2xl text-lg text-pretty text-muted-foreground @2xl:text-xl">{content.body}</p>
			{/if}
			<div class="flex flex-wrap gap-3 pt-2">
				<Button size="lg">{content.action}<ArrowRight aria-hidden="true" /></Button>
				<Button size="lg" variant="ghost">How it works</Button>
			</div>
		</div>

		{#if beside.length}
			<ul class="hidden border-s-2 border-primary ps-5 @4xl:grid @4xl:gap-5">
				{#each beside as value (value.value)}
					<li>
						<p class="heading text-base">{value.value}</p>
						<p class="mt-1 text-sm text-pretty text-muted-foreground">{value.meaning}</p>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>
