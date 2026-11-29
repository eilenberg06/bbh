<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import type { ExportEntry, ExportGroup } from '#lib/exports.ts';
	import ExportRow from './ExportRow.svelte';
	import FamilyRow from './FamilyRow.svelte';
	import { fileCount, files, grouped, narrowed } from './downloads.ts';

	/**
	 * Every export, by group, with a filter that matches file names, titles and what each is, and
	 * a switch per group. Built for forty files and more: families of files fold into one row, and
	 * a group appears as soon as the server lists a file in it.
	 */
	let { exports, origin }: { exports: ExportEntry[]; origin: string } = $props();

	let query = $state('');
	let only = $state<ExportGroup | undefined>();

	const groups = $derived(grouped(exports));
	const shown = $derived(narrowed(groups, query, only));
	const count = $derived(shown.reduce((sum, group) => sum + fileCount(group.rows), 0));
	const filtering = $derived(query.trim().length > 0);

	function clear() {
		query = '';
		only = undefined;
	}
</script>

<div class="no-print grid gap-3">
	<div class="relative max-w-md">
		<label for="find-export" class="sr-only">Find a file</label>
		<Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
		<Input id="find-export" type="search" bind:value={query} placeholder="Find a file: svg, tokens, react, figma…" class="ps-9" autocomplete="off" />
	</div>
	<div class="flex flex-wrap gap-1.5" role="group" aria-label="Show one group">
		<button
			type="button"
			class={['rounded-[calc(var(--radius)*2)] border-(length:--border-width) border-border px-3 py-1 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none', !only ? 'bg-primary text-primary-foreground' : 'hover:bg-accent hover:text-accent-foreground']}
			aria-pressed={!only}
			onclick={() => (only = undefined)}>All <span class="tabular-nums opacity-70">{exports.length}</span></button
		>
		{#each groups as group (group.group)}
			<button
				type="button"
				class={['rounded-[calc(var(--radius)*2)] border-(length:--border-width) border-border px-3 py-1 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none', only === group.group ? 'bg-primary text-primary-foreground' : 'hover:bg-accent hover:text-accent-foreground']}
				aria-pressed={only === group.group}
				onclick={() => (only = only === group.group ? undefined : group.group)}
				>{group.title} <span class="tabular-nums opacity-70">{group.total}</span></button
			>
		{/each}
	</div>
	<p class="text-sm text-muted-foreground" aria-live="polite">
		{#if filtering || only}{count ? `${files(count)} shown.` : ''}{/if}
	</p>
</div>

{#if !shown.length}
	<div class="rounded-lg border border-dashed border-border px-5 py-8 text-center">
		<p class="font-medium">Nothing matches “{query.trim()}”{only ? ` in ${groups.find((group) => group.group === only)?.title}` : ''}.</p>
		<p class="mt-1 text-sm text-muted-foreground">Try a file type (svg, json, zip) or what it is for (figma, react, icon).</p>
		<Button variant="outline" size="sm" class="mt-4" onclick={clear}>Show every file</Button>
	</div>
{:else}
	<div class="mt-2">
		{#each shown as group (group.group)}
			<section id="group-{group.group}" class="grid scroll-mt-20 gap-x-8 border-t border-border py-4 md:grid-cols-[11rem_minmax(0,1fr)]" aria-labelledby="group-title-{group.group}">
				<div class="pt-4">
					<h3 id="group-title-{group.group}" class="heading text-lg/tight">{group.title}</h3>
					<p class="mt-1 text-sm text-muted-foreground tabular-nums">
						{group.ready === group.total ? `${files(group.total)}, all ready` : `${group.ready} of ${files(group.total)} ready`}
					</p>
				</div>
				<ul class="min-w-0 divide-y divide-border">
					{#each group.rows as row (row.kind === 'file' ? row.entry.file : `${row.folder}/`)}
						{#if row.kind === 'file'}
							<ExportRow entry={row.entry} {origin} />
						{:else}
							<FamilyRow {row} {origin} open={filtering} />
						{/if}
					{/each}
				</ul>
			</section>
		{/each}
	</div>
{/if}
