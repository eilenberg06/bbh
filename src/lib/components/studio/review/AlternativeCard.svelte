<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { Alternative } from '#lib/audit.ts';
	import { cn } from '#lib/utils.ts';
	import { withoutTools } from '../shell/frame.ts';

	/**
	 * One way out of a finding as a card: its letter, title, what it does, and the colours it would
	 * bring. A card with an action applies on click; one without is advice and says so, since
	 * there is nothing the studio can run for it. The card under the pointer or the keyboard, and
	 * the one being applied, stand out with a bold edge in the brand colour, not a hairline.
	 */
	let {
		alternative,
		pending = false,
		disabled = false,
		onapply
	}: {
		alternative: Alternative;
		/** This one is being applied right now. */
		pending?: boolean;
		/** Something else is running; nothing can be applied until it is done. */
		disabled?: boolean;
		onapply: () => void;
	} = $props();

	const swatches = $derived(alternative.swatches ?? []);
	// Written for a model too: what names a tool is left out.
	const note = $derived(withoutTools(alternative.note ?? ''));
</script>

{#snippet body()}
	<span class="flex items-start gap-3">
		<span
			class={cn(
				'grid size-6 shrink-0 place-items-center rounded-full border border-border text-xs font-medium',
				alternative.action && 'group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors'
			)}
			aria-hidden="true"
		>
			{#if pending}<LoaderCircle class="size-3.5 animate-spin" />{:else}{alternative.label}{/if}
		</span>
		<span class="grid min-w-0 gap-1">
			<span class="heading text-sm leading-snug">{alternative.title}</span>
			{#if note}<span class="text-xs leading-relaxed break-words text-muted-foreground">{note}</span>{/if}
		</span>
	</span>
	{#if swatches.length}
		<span class="mt-3 flex flex-wrap gap-1.5" aria-label="Colours: {swatches.join(', ')}">
			{#each swatches as swatch, index (index)}
				<span class="grid justify-items-center gap-1">
					<span class="h-8 w-10 rounded-md border border-border shadow-xs" style:background-color={swatch}></span>
					<span class="font-mono text-[10px] leading-none text-muted-foreground uppercase">{swatch}</span>
				</span>
			{/each}
		</span>
	{/if}
	<span class="mt-3 block text-xs font-medium">
		{#if !alternative.action}
			<span class="text-muted-foreground">Advice only: nothing to run</span>
		{:else if pending}
			<span class="text-muted-foreground">Applying…</span>
		{:else}
			<span class="inline-flex items-center gap-1">Take {alternative.label}<ArrowRight class="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
		{/if}
	</span>
{/snippet}

{#if alternative.action}
	<button
		type="button"
		class={cn(
			'group flex h-full w-full flex-col rounded-lg border-2 border-border bg-card p-3 text-start text-card-foreground shadow-xs transition-colors outline-none hover:border-primary hover:ring-[3px] hover:ring-primary/25 focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
			pending && 'border-primary ring-[3px] ring-primary/25 disabled:opacity-100'
		)}
		disabled={disabled || pending}
		aria-busy={pending}
		onclick={onapply}
	>
		{@render body()}
	</button>
{:else}
	<div class="flex h-full flex-col rounded-lg border-2 border-dashed border-border p-3">
		{@render body()}
	</div>
{/if}
