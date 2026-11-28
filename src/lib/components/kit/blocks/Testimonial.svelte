<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import BrandSign from './BrandSign.svelte';
	import type { BlockContent } from './content.ts';

	/**
	 * One quotation, large, with who said it. Made for a customer's words; the kit has none and
	 * never invents a person, so unless a quote is passed it quotes the brand itself (its vision,
	 * else its purpose, else its own paragraph) and says so in the attribution.
	 */
	let {
		content,
		quote,
		author,
		role,
		class: className
	}: {
		content: BlockContent;
		/** A real person's words. Left out, the brand's own. */
		quote?: string;
		author?: string;
		/** Who the person is ("Carpenter, Leipzig"). */
		role?: string;
		class?: string;
	} = $props();

	const own = $derived(
		content.vision ? { text: content.vision, from: 'Our vision' } : content.purpose ? { text: content.purpose, from: 'Why we exist' } : { text: content.body, from: 'In our own words' }
	);
	const text = $derived(quote ?? own.text);
	const who = $derived(quote ? author : content.name);
	const what = $derived(quote ? role : own.from);
</script>

{#if text}
	<section class={cn('@container bg-background text-foreground', className)}>
		<figure class="mx-auto grid max-w-4xl grid-cols-1 gap-8 px-5 py-14 @2xl:px-10 @2xl:py-20">
			<span aria-hidden="true" class="heading -mb-6 text-7xl/none text-primary @2xl:text-8xl/none">“</span>
			<blockquote class="heading text-2xl/snug tracking-tight text-balance @xl:text-3xl/snug @4xl:text-4xl/tight">
				<p>{text}</p>
			</blockquote>
			<figcaption class="flex flex-wrap items-center gap-x-4 gap-y-2">
				{#if !quote && content.logo}
					<BrandSign name={content.name} logo={content.logo} showName={false} size="sm" />
					<span class="h-6 w-(--border-width) bg-border" aria-hidden="true"></span>
				{/if}
				<span class="grid text-sm">
					{#if who}<span class="font-medium">{who}</span>{/if}
					{#if what}<span class="text-muted-foreground">{what}</span>{/if}
				</span>
			</figcaption>
		</figure>
	</section>
{/if}
