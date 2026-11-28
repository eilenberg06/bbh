<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Look } from '#lib/theme.ts';
	import { cn } from '#lib/utils.ts';
	import type { Mode } from './kit.ts';
	import Theme from './Theme.svelte';

	/**
	 * One section of the brand: a sheet in the brand's own look on the neutral page. The frame and
	 * the label belong to the page, everything inside to the brand.
	 */
	let {
		label,
		note,
		stale = false,
		look,
		mode,
		class: className,
		children
	}: {
		label: string;
		/** A short remark on the right of the label. */
		note?: Snippet;
		/** Decided before an earlier step changed. */
		stale?: boolean;
		look: Look;
		mode: Mode;
		class?: string;
		children: Snippet;
	} = $props();
</script>

<section class={cn('overflow-hidden rounded-[10px] border border-border', className)}>
	<Theme {look} {mode} class="@container flex h-full flex-col">
		<header class="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 px-5 pt-4 sm:px-7 sm:pt-5">
			<h2 class="eyebrow text-muted-foreground">{label}</h2>
			{#if stale}
				<span
					class="eyebrow inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-px"
					title="Decided before an earlier step changed. Worth a second look."
				>
					<span class="size-1.5 rounded-full bg-amber-500"></span>Review
				</span>
			{/if}
			{#if note}<span class="eyebrow ms-auto text-muted-foreground">{@render note()}</span>{/if}
		</header>
		<div class="flex-1 px-5 pt-5 pb-6 sm:px-7 sm:pb-8">
			{@render children()}
		</div>
	</Theme>
</section>
