<script lang="ts">
	import type { Draft, Imagery, Option, OptionStep, Voice } from '#lib/brand.ts';
	import type { Mode } from '#lib/components/brand/kit.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import type { Look } from '#lib/theme.ts';

	/**
	 * The options side by side in miniature, above the large cards: three tiles that always sit in
	 * one row, even at phone width and beside the conversation, where the cards stack and the
	 * three are never on screen at once. Each tile wears its option's look (type, colours, corners,
	 * surface), so the difference shows at a glance; a click takes the person to the full card.
	 */
	let {
		draft,
		step,
		options,
		looks,
		mode,
		anchor
	}: { draft: Draft; step: OptionStep; options: Option[]; looks: Look[]; mode: Mode; anchor: (label: string) => string } = $props();

	const name = $derived(draft.name);

	function show(label: string) {
		const card = document.getElementById(anchor(label));
		card?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
		card?.querySelector<HTMLButtonElement>('footer button')?.focus({ preventScroll: true });
	}
</script>

<div class="grid gap-2">
	<p class="eyebrow text-muted-foreground">At a glance</p>
	<ul class="grid grid-cols-3 gap-2 sm:gap-3">
		{#each options as option, i (option.label)}
			<li class="min-w-0">
				<button
					type="button"
					class="grid h-full w-full min-w-0 content-start gap-2 rounded-xl border-(length:--border-width) border-border p-1.5 text-start transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:p-2"
					onclick={() => show(option.label)}
					aria-label="Option {option.label}: {option.title}. Show the whole option."
				>
					<Theme look={looks[i]} {mode} class="grid min-w-0 gap-2 overflow-hidden rounded-lg bg-background p-2 text-foreground sm:p-3">
						<span class="flex items-baseline justify-between gap-1">
							<span class="heading truncate text-2xl/none sm:text-3xl/none">Aa</span>
							<span class="eyebrow text-muted-foreground">{option.label}</span>
						</span>
						{#if step === 'voice'}
							<span class="heading line-clamp-4 text-sm/snug text-pretty">{(option.value as Voice).samples.headline}</span>
						{:else if step === 'imagery'}
							<span class="line-clamp-4 text-xs/snug text-muted-foreground">{(option.value as Imagery).attributes.join(' · ')}</span>
						{:else}
							<span class="grid gap-1.5 rounded-lg border-(length:--border-width) border-border bg-card p-1.5 text-card-foreground shadow-sm sm:p-2">
								<span class="truncate text-xs/tight">{name}</span>
								<span class="h-5 rounded-md bg-primary sm:h-6" aria-hidden="true"></span>
							</span>
							<span class="flex gap-1" aria-hidden="true">
								{#each ['bg-primary', 'bg-secondary', 'bg-accent', 'bg-muted'] as fill (fill)}
									<span class="size-3 rounded-full border border-border {fill} sm:size-4"></span>
								{/each}
							</span>
						{/if}
					</Theme>
					<span class="line-clamp-2 px-0.5 text-xs font-medium sm:text-sm">{option.title}</span>
				</button>
			</li>
		{/each}
	</ul>
</div>
