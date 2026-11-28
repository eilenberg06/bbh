<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import { cn } from '#lib/utils.ts';
	import { tag, type BlockContent, type Level } from './content.ts';

	/**
	 * One plan or product as a card: its name, what it is, the price, what it includes and the
	 * call to action. The same block as `brand-pricing-card` in the React export: the brand knows no
	 * prices, so a price shows only when one is passed, and what is included is the brand's values.
	 */
	let {
		content,
		price,
		period,
		badge,
		highlighted = false,
		level = 2,
		class: className
	}: {
		content: BlockContent;
		/** The price as it should read ("€49"). Left out, no price is shown. */
		price?: string;
		/** What the price is per ("per month"). */
		period?: string;
		/** A small label at the top ("Most chosen"). */
		badge?: string;
		/** Drawn in the brand colour, for the plan to recommend. */
		highlighted?: boolean;
		level?: Level;
		class?: string;
	} = $props();

	const features = $derived(content.values.map((v) => ({ value: v.value, meaning: v.meaning })));
	const description = $derived(content.mission || content.body);
</script>

<Card.Root class={cn('w-full min-w-0', highlighted && 'border-primary ring-1 ring-primary', className)}>
	<Card.Header class="gap-2">
		{#if badge}<Badge class="mb-1">{badge}</Badge>{/if}
		<svelte:element this={tag(level)} class="heading text-2xl/tight">{content.name}</svelte:element>
		{#if description}<Card.Description class="text-pretty">{description}</Card.Description>{/if}
	</Card.Header>
	<Card.Content class="grid gap-6">
		{#if price}
			<p class="flex flex-wrap items-baseline gap-x-1.5">
				<span class="heading text-5xl/none tracking-tight">{price}</span>
				{#if period}<span class="text-sm text-muted-foreground">{period}</span>{/if}
			</p>
		{/if}
		{#if features.length}
			{#if price}<Separator />{/if}
			<ul class="grid gap-3 text-sm">
				{#each features as feature (feature.value)}
					<li class="flex gap-2.5">
						<Check aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-primary" />
						<span class="text-pretty"><span class="font-medium">{feature.value}.</span> <span class="text-muted-foreground">{feature.meaning}</span></span>
					</li>
				{/each}
			</ul>
		{/if}
	</Card.Content>
	<Card.Footer class="mt-auto">
		<Button class="w-full" variant={highlighted ? 'default' : 'outline'}>{content.action}</Button>
	</Card.Footer>
</Card.Root>
