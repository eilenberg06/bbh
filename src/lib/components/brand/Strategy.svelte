<script lang="ts">
	import type { Strategy } from '#lib/brand.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';

	/** The strategy as far as it is written. Sections without an answer say so. */
	let { strategy }: { strategy: Partial<Strategy> } = $props();

	const sections = $derived([
		{ label: 'Mission', text: strategy.mission },
		{ label: 'Vision', text: strategy.vision },
		{ label: 'Audience', text: strategy.audience },
		{ label: 'Positioning', text: strategy.positioning }
	]);
</script>

{#snippet open()}<span class="text-muted-foreground italic">Not answered yet.</span>{/snippet}

<div class="grid gap-8 @4xl:grid-cols-[5fr_7fr] @4xl:gap-12">
	<div>
		<p class="eyebrow text-muted-foreground">Purpose</p>
		{#if strategy.purpose}
			<p class="heading mt-2 text-3xl/[1.12] @xl:text-4xl/[1.1]">{strategy.purpose}</p>
		{:else}
			<p class="mt-2 text-base">{@render open()}</p>
		{/if}

		<p class="eyebrow mt-8 text-muted-foreground">Personality</p>
		{#if strategy.personality?.length}
			<ul class="mt-2 flex flex-wrap gap-1.5">
				{#each strategy.personality as trait (trait)}
					<li><Badge variant="outline" class="px-2.5 py-1 text-[13px] font-normal">{trait}</Badge></li>
				{/each}
			</ul>
		{:else}
			<p class="mt-2 text-base">{@render open()}</p>
		{/if}
	</div>

	<dl class="grid content-start gap-x-10 @2xl:grid-cols-2">
		{#each sections as { label, text } (label)}
			<div class="border-t border-border py-4">
				<dt class="eyebrow text-muted-foreground">{label}</dt>
				<dd class="mt-1.5 text-[15px]/6 text-pretty">
					{#if text}{text}{:else}{@render open()}{/if}
				</dd>
			</div>
		{/each}
	</dl>
</div>

<div class="mt-8">
	<p class="eyebrow text-muted-foreground">Next to whom</p>
	{#if strategy.competitors?.length}
		<ul class="mt-2">
			{#each strategy.competitors as { name, colors, note } (name)}
				<li class="grid gap-x-8 gap-y-0.5 border-t border-border py-3 text-[15px]/6 @2xl:grid-cols-[1fr_1.4fr_3fr]">
					<span class="font-semibold">{name}</span>
					<span class="text-muted-foreground">{colors}</span>
					<span class="text-pretty">{note}</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="mt-2 text-base">{@render open()}</p>
	{/if}
</div>
