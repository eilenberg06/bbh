<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { ToolSummary } from './connect.ts';

	/**
	 * What the build server's tools do, from their own descriptions: what each gives and when
	 * Claude calls it, with the whole description, as Claude reads it, one click away.
	 */
	let { tools }: { tools: ToolSummary[] } = $props();
</script>

<ul class="grid gap-3 md:grid-cols-2">
	{#each tools as tool (tool.name)}
		<li class="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm">
			<p class="font-mono text-sm font-medium break-all">{tool.name}</p>
			<p class="text-sm">{tool.what}</p>
			{#if tool.when}<p class="text-sm text-muted-foreground">{tool.when}</p>{/if}
			{#if tool.full !== tool.what}
				<details class="group mt-auto">
					<summary
						class="no-print flex w-fit cursor-pointer list-none items-center gap-1 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden"
					>
						<ChevronDown class="size-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
						What Claude reads
					</summary>
					<p class="mt-2 rounded-md bg-muted p-3 text-xs/relaxed text-muted-foreground">{tool.full}</p>
				</details>
			{/if}
		</li>
	{/each}
</ul>
