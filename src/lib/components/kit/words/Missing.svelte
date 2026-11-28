<script lang="ts">
	import type { Snippet } from 'svelte';
	import { at } from '#lib/at.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { VIEW_NAMES, type View } from '#lib/studio.ts';

	/**
	 * What a kit page says where something is not decided yet: what is missing, and where to decide
	 * it, in the studio (the step's own panel) or with Claude over MCP (the tool to ask for). Quiet
	 * in the brand's look, so a half-finished kit still reads as one page.
	 */
	let {
		title,
		view,
		tool,
		compact = false,
		children
	}: {
		title: string;
		/** The studio panel where it is decided. */
		view: View | 'start';
		/** The tool a Claude session decides it with. */
		tool?: string;
		/** One line inside a section, instead of a block of its own. */
		compact?: boolean;
		children?: Snippet;
	} = $props();

	const href = $derived(at(view === 'start' ? '/start' : `/studio?view=${view}`));
	// The public cannot open the studio: it reads only what is missing.
	const team = useTeam();
	const where = $derived(view === 'start' ? 'Start a brand' : `Open ${VIEW_NAMES[view]} in the studio`);
</script>

{#if compact}
	<p class="text-base/7 text-muted-foreground">
		<span class="italic">{title}</span>
		{#if team()}<a class="no-print ms-1 font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground" {href}>{where}</a>{/if}
	</p>
{:else}
	<div class="rounded-lg border border-dashed border-border px-5 py-6 @2xl:px-8 @2xl:py-8">
		<p class="heading text-xl/7">{title}</p>
		{#if children}<div class="mt-2 max-w-[62ch] text-base/7 text-pretty text-muted-foreground">{@render children()}</div>{/if}
		{#if team()}<p class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
			<a
				class="no-print inline-flex h-9 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				{href}>{where}</a
			>
			{#if tool}
				<span class="text-muted-foreground">or ask Claude, connected to this server, to call <code class="font-mono text-[0.8125rem] text-foreground">{tool}</code></span>
			{/if}
		</p>{/if}
	</div>
{/if}
