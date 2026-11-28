<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { figureTexts, figuresIn, tag, type BlockContent, type Level } from './content.ts';

	/**
	 * A band of large figures, each with the sentence that gives it meaning. It never invents a
	 * number: the figures are the ones the brand's own words state ("thirteen minutes"). Where the
	 * words state fewer than two, the band shows the first values as large words instead, and with
	 * neither it renders nothing.
	 */
	let { content, level = 2, class: className }: { content: BlockContent; level?: Level; class?: string } = $props();

	const figures = $derived(figuresIn(figureTexts(content), 4));
	const numbers = $derived(figures.length >= 2);
	const items = $derived(
		numbers
			? figures.map((f) => ({ big: f.figure, unit: f.unit, label: f.label }))
			: content.values.slice(0, 3).map((v) => ({ big: v.value, unit: '', label: v.meaning }))
	);
	const COLUMNS: Record<number, string> = { 2: '@2xl:grid-cols-2', 3: '@3xl:grid-cols-3', 4: '@2xl:grid-cols-2 @4xl:grid-cols-4' };
</script>

{#if items.length}
	<section class={cn('@container bg-background text-foreground', className)}>
		<div class="grid grid-cols-1 gap-10 px-5 py-14 @2xl:px-10 @2xl:py-16">
			<svelte:element this={tag(level)} class="heading max-w-2xl text-3xl/[1.1] tracking-tight @2xl:text-4xl/[1.08]">
				{numbers ? `${content.name} in numbers` : `What ${content.name} holds to`}
			</svelte:element>
			<ul class={cn('grid grid-cols-1 gap-x-8 gap-y-8', COLUMNS[items.length])}>
				{#each items as item (item.label)}
					<li class="flex min-w-0 flex-col gap-3 border-t-(length:--border-width) border-border pt-5">
						<p class="flex flex-wrap items-baseline gap-x-2 text-primary">
							<span class={cn('heading tracking-tight', numbers ? 'text-6xl/none @4xl:text-7xl/none' : 'text-3xl/none @2xl:text-4xl/none')}>{item.big}</span>
							{#if item.unit}<span class="text-lg font-medium">{item.unit}</span>{/if}
						</p>
						<p class="text-sm text-pretty text-muted-foreground">{item.label}</p>
					</li>
				{/each}
			</ul>
		</div>
	</section>
{/if}
