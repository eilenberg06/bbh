<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock';
	import Download from '@lucide/svelte/icons/download';
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { ExportEntry } from '#lib/exports.ts';
	import CommandBox from './CommandBox.svelte';
	import { FEATURED_FOR, absolute, installCommand, savedName, sentence } from './downloads.ts';

	/**
	 * One of the few files most people come for, as a card at the top of Downloads: what it is for
	 * in their words, what is in it, the command or the download, or why it cannot be had yet.
	 */
	let { entry, origin, primary = false }: { entry: ExportEntry; origin: string; primary?: boolean } = $props();

	const href = $derived(at(entry.href));
	const address = $derived(absolute(origin, href));
	const command = $derived(entry.unavailable ? undefined : installCommand(entry, address));
</script>

<article class="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm">
	<div>
		<p class="eyebrow text-muted-foreground">{FEATURED_FOR[entry.file] ?? entry.title}</p>
		<h3 class="heading mt-1.5 text-xl/tight">{entry.title}</h3>
		<p class="mt-0.5 font-mono text-xs break-all text-muted-foreground">{entry.file}</p>
	</div>
	<p class="text-sm text-muted-foreground">{entry.what}</p>
	<div class="mt-auto grid gap-2">
		{#if entry.unavailable}
			<p class="flex gap-2 rounded-md border border-dashed border-border px-3 py-2 text-sm"><Clock class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not ready yet" />{sentence(entry.unavailable)}</p>
		{:else}
			{#if command}<CommandBox wrap text={command} label="the command that installs {entry.file}" />{/if}
			<div class="no-print flex flex-wrap items-center gap-2">
				<Button href={href} download={savedName(entry.file)} data-sveltekit-reload variant={primary ? 'default' : 'outline'} size="sm">
					<Download aria-hidden="true" />Download<span class="sr-only"> {entry.file}</span>
				</Button>
				<CopyButton text={address} label="Copy link" what="the address of {entry.file}" />
			</div>
		{/if}
	</div>
</article>
