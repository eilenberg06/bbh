<script lang="ts">
	import { at } from '#lib/at.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { cn } from '#lib/utils.ts';

	/**
	 * One of the brand's own pictures as a quiet header image above a panel (Collect, Finish), so the
	 * studio feels like the brand's place and not only takes its colours. The server names it in the
	 * state (`StudioState.picture`), before and after adoption, so the panel is laid out with it from
	 * the first paint. It is decoration (`alt=""`), cut to a fixed strip. Without a picture that can
	 * carry it, or when it does not load, nothing is shown.
	 */
	let { studio, class: className }: { studio: Studio; class?: string } = $props();

	const src = $derived(studio.state.picture ?? studio.state.preview?.picture ?? null);
	let broken = $state<string | null>(null);
</script>

{#if src && src !== broken}
	<div class={cn('aspect-[3/1] overflow-hidden rounded-xl border-(length:--border-width) border-border bg-muted sm:aspect-[5/1]', className)}>
		<img src={at(src)} alt="" decoding="async" class="size-full object-cover" onerror={() => (broken = src)} />
	</div>
{/if}
