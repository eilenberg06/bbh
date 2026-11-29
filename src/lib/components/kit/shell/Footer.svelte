<script lang="ts">
	import { at } from '#lib/at.ts';
	import type { Mode } from '#lib/components/brand/kit.ts';
	import { longDate, pageHref } from './nav.ts';

	/**
	 * The foot of every kit page: whose guidelines these are, and as of when (the day they were
	 * published, or today for a draft, which can still change), with the two pages people come
	 * back for. Nothing in it is about the tool the kit was made with.
	 */
	let {
		name,
		published,
		asOf,
		mode,
		own = 'light'
	}: { name: string | null; published: { at: string } | null; asOf: string; mode: Mode; own?: Mode } = $props();

	const date = $derived(longDate(published?.at ?? asOf));
	const year = $derived(new Date(published?.at ?? asOf).getUTCFullYear());
</script>

<footer class="mt-8 border-t border-border">
	<div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-8 text-sm text-muted-foreground sm:px-8 lg:px-12">
		<div class="grid gap-1">
			{#if name}
				<p><span class="text-foreground">{name}</span> brand guidelines</p>
				<p>
					{#if published}Published {date}.{:else}Draft as of {date}; it may still change.{/if}
					{#if !Number.isNaN(year)}© {year} {name}.{/if}
				</p>
			{:else}
				<p>Brand guidelines</p>
			{/if}
		</div>
		{#if name}
			<nav class="no-print flex flex-wrap gap-x-5 gap-y-2" aria-label="More">
				<a class="transition-colors hover:text-foreground" href={pageHref(at('/kit/downloads'), mode, own)}>Downloads</a>
				<a class="transition-colors hover:text-foreground" href={pageHref(at('/kit/ai'), mode, own)}>Build with AI</a>
				<a class="transition-colors hover:text-foreground" href="#top">Back to top</a>
			</nav>
		{/if}
	</div>
</footer>
