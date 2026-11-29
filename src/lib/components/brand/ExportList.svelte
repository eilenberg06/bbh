<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Copy from '@lucide/svelte/icons/copy';
	import { onMount } from 'svelte';
	import { at } from '#lib/at.ts';
	import { EXPORT_GROUPS, EXPORT_GROUP_NAMES, type ExportEntry } from '#lib/exports.ts';
	import { Button } from '#lib/components/ui/button/index.ts';

	/**
	 * Every export of the brand, by group: what each file is, its install command, and for those
	 * that cannot be had yet, why. Built to stay readable with forty files as with seven: a group
	 * shows its first few files and folds the rest, and files that wait for the same thing share
	 * one line.
	 */
	let { origin, exports }: { origin: string; exports: ExportEntry[] } = $props();

	/** Files a group shows before the rest are folded away. */
	const SHOWN = 4;

	// The server only knows its address as the request reached it; behind a proxy that can be the
	// wrong scheme. Once the page runs in the browser, the address bar is the better source.
	let seen = $state<string>();
	onMount(() => {
		seen = location.origin;
	});
	const absolute = (entry: ExportEntry) => `${seen ?? origin}${at(entry.href)}`;
	const command = (entry: ExportEntry) => entry.install!.replaceAll('{url}', absolute(entry));

	const groups = $derived(
		EXPORT_GROUPS.map((group) => {
			const all = exports.filter((entry) => entry.group === group);
			const ready = all.filter((entry) => !entry.unavailable);
			const waiting = new Map<string, ExportEntry[]>();
			for (const entry of all) if (entry.unavailable) waiting.set(entry.unavailable, [...(waiting.get(entry.unavailable) ?? []), entry]);
			return { group, all, ready, waiting: [...waiting] };
		}).filter(({ all }) => all.length)
	);
	const total = $derived(exports.length);
	const available = $derived(exports.filter((entry) => !entry.unavailable).length);

	let copied = $state<string>();
	async function copy(entry: ExportEntry) {
		try {
			await navigator.clipboard.writeText(command(entry));
			copied = entry.file;
			setTimeout(() => (copied = copied === entry.file ? undefined : copied), 1600);
		} catch {
			// No clipboard access (an insecure origin, a denied permission): the text can still be selected.
		}
	}

	/** "no logo is chosen yet: draw one" as a sentence. */
	const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1).replace(/\.$/, '')}.`;
</script>

{#snippet row(entry: ExportEntry)}
	<li class="py-2.5">
		<a
			href={at(entry.href)}
			data-sveltekit-reload
			class="font-mono text-[13px] font-medium break-all underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
		>
			{entry.file}
		</a>
		<p class="mt-0.5 text-sm text-muted-foreground">{entry.what}</p>
		{#if entry.install}
			<div class="mt-2 flex max-w-full items-center gap-1 rounded-md border border-border bg-background py-1 ps-3 pe-1 text-foreground">
				<code class="min-w-0 flex-1 overflow-x-auto py-1 font-mono text-xs whitespace-nowrap">{command(entry)}</code>
				<Button variant="ghost" size="icon-sm" onclick={() => copy(entry)} aria-label="Copy the command that installs {entry.file}" class="shrink-0">
					{#if copied === entry.file}<Check aria-hidden="true" />{:else}<Copy aria-hidden="true" />{/if}
				</Button>
			</div>
		{/if}
	</li>
{/snippet}

<p class="mb-1 text-sm text-muted-foreground">
	{available === total ? `${total} files, all ready.` : `${available} of ${total} files ready; the rest say what they wait for.`}
</p>
<span class="sr-only" aria-live="polite">{copied ? 'Copied' : ''}</span>

<div>
	{#each groups as { group, all, ready, waiting } (group)}
		<section class="grid gap-x-8 border-t border-border py-3 sm:grid-cols-[9rem_1fr]" aria-labelledby="export-group-{group}">
			<h3 id="export-group-{group}" class="pt-2.5 text-sm font-medium">
				{EXPORT_GROUP_NAMES[group]}
				<span class="ms-1 font-normal text-muted-foreground tabular-nums sm:ms-0 sm:block">{ready.length} of {all.length}</span>
			</h3>
			<div class="min-w-0">
				{#if ready.length}
					<ul>
						{#each ready.slice(0, SHOWN) as entry (entry.file)}{@render row(entry)}{/each}
					</ul>
					{#if ready.length > SHOWN}
						<details class="group">
							<summary
								class="flex w-fit cursor-pointer list-none items-center gap-1 rounded-md py-1.5 text-sm font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground [&::-webkit-details-marker]:hidden"
							>
								<ChevronDown class="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
								<span class="group-open:hidden">{ready.length - SHOWN} more</span><span class="hidden group-open:inline">Fewer</span>
							</summary>
							<ul>
								{#each ready.slice(SHOWN) as entry (entry.file)}{@render row(entry)}{/each}
							</ul>
						</details>
					{/if}
				{/if}
				{#each waiting as [reason, files] (reason)}
					<div class="py-2.5 text-sm text-muted-foreground">
						{#if files.length <= 3}
							<p>
								{#each files as entry, i (entry.file)}<span class="font-mono text-[13px] break-all text-foreground/70">{entry.file}</span>{i < files.length - 1 ? ', ' : ''}{/each}:
								{sentence(reason)}
							</p>
						{:else}
							<details class="group">
								<summary class="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
									<span class="font-medium text-foreground/70 underline decoration-border underline-offset-4">{files.length} files</span>
									wait: {sentence(reason)}
								</summary>
								<p class="mt-1.5 font-mono text-[13px] break-all text-foreground/70">{files.map((entry) => entry.file).join(', ')}</p>
							</details>
						{/if}
					</div>
				{/each}
			</div>
		</section>
	{/each}
</div>
