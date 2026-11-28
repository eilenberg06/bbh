<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { at } from '#lib/at.ts';
	import type { ExportEntry } from '#lib/exports.ts';
	import CommandBox from './CommandBox.svelte';
	import ExportRow from './ExportRow.svelte';
	import { absolute, files, sentence, type Row } from './downloads.ts';

	/**
	 * A family of files that belong together (the React registry's items, the brand's font files)
	 * as one row that opens to show each file. Where every item installs with the same shadcn
	 * command, the row also offers all of them in one command. Opened by itself while a filter
	 * finds something inside.
	 */
	let { row, origin, open = false }: { row: Extract<Row, { kind: 'family' }>; origin: string; open?: boolean } = $props();

	const ready = $derived(row.members.filter((member) => !member.unavailable));
	const reasons = $derived([...new Set(row.members.flatMap((member) => (member.unavailable ? [member.unavailable] : [])))]);
	const lead = $derived(row.head?.what ?? `${files(row.members.length)} that belong together.`);

	/** The items that install with the shadcn CLI, all in one command, when they share it. */
	const all = $derived.by(() => {
		const items = ready.filter((member: ExportEntry) => member.install);
		const template = items[0]?.install;
		if (items.length < 2 || !template?.endsWith(' {url}') || items.some((member) => member.install !== template)) return undefined;
		return `${template.slice(0, -' {url}'.length)} ${items.map((member) => absolute(origin, at(member.href))).join(' ')}`;
	});
</script>

<li class="py-2">
	<details class="group" {open}>
		<summary
			class="flex cursor-pointer list-none items-start gap-3 rounded-md py-2 transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden"
		>
			<span class="grid size-12 shrink-0 place-items-center rounded-md border border-border bg-muted font-mono text-xs text-muted-foreground" aria-hidden="true"
				>{row.folder}/</span
			>
			<span class="min-w-0 flex-1">
				<span class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
					<span class="font-medium">{row.title}</span>
					<span class="text-xs text-muted-foreground tabular-nums">
						{ready.length === row.members.length ? files(row.members.length) : `${ready.length} of ${files(row.members.length)} ready`}
					</span>
				</span>
				<span class="mt-1 block max-w-prose text-sm text-muted-foreground">{lead}</span>
				{#if !ready.length && reasons.length === 1}
					<span class="mt-2 flex max-w-prose gap-2 text-sm text-foreground/80"><Clock class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not ready yet" />{sentence(reasons[0])}</span>
				{/if}
			</span>
			<span class="no-print mt-1 inline-flex shrink-0 items-center gap-1 text-sm font-medium">
				<span class="hidden sm:inline group-open:hidden">Show files</span><span class="hidden sm:group-open:inline">Hide</span>
				<ChevronDown class="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
			</span>
		</summary>
		<div class="ms-0 border-s border-border ps-4 sm:ms-6 sm:ps-6">
			{#if all}
				<div class="pt-2 pb-1">
					<p class="text-sm font-medium">All of them in one command</p>
					<CommandBox text={all} label="the command that installs every file of {row.title}" class="mt-2 max-w-2xl" />
				</div>
			{/if}
			<ul class="divide-y divide-border">
				{#each row.members as member (member.file)}
					<ExportRow entry={member} {origin} />
				{/each}
			</ul>
		</div>
	</details>
</li>
