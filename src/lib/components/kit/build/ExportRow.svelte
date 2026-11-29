<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock';
	import Download from '@lucide/svelte/icons/download';
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { ExportEntry } from '#lib/exports.ts';
	import CommandBox from './CommandBox.svelte';
	import { absolute, installCommand, isPicture, savedName, sentence } from './downloads.ts';

	/**
	 * One file of the list: a small preview when it is a picture of ours, its title and file name,
	 * what it is, the command that installs it with this server's address, and its download. A
	 * file that cannot be had yet says why instead, and offers nothing to click. `note` says how
 * the file is used, where that is not plain from what it is.
	 */
	let { entry, origin, note }: { entry: ExportEntry; origin: string; note?: string } = $props();

	const href = $derived(at(entry.href));
	const address = $derived(absolute(origin, href));
	const command = $derived(entry.unavailable ? undefined : installCommand(entry, address));
	const preview = $derived(!entry.unavailable && isPicture(entry.file));
</script>

<li class="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-6">
	<div class="flex min-w-0 gap-3">
		{#if preview}
			<!-- Our own exports, made from the checked logo; still only ever an image. -->
			<div class="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-[repeating-conic-gradient(var(--muted)_0_25%,var(--background)_0_50%)] bg-[length:12px_12px] p-1.5">
				<img src={href} alt="" loading="lazy" class="max-h-full max-w-full object-contain" />
			</div>
		{/if}
		<div class="min-w-0 flex-1">
			<p class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
				<span class="font-medium">{entry.title}</span>
				{#if entry.title !== entry.file}<span class="font-mono text-xs break-all text-muted-foreground">{entry.file}</span>{/if}
			</p>
			<p class="mt-1 max-w-prose text-sm text-muted-foreground">{entry.what}</p>
			{#if note && !entry.unavailable}<p class="mt-1 max-w-prose text-sm"><span class="font-medium">How to use it:</span> {note}</p>{/if}
			{#if entry.unavailable}
				<p class="mt-2 flex max-w-prose gap-2 text-sm text-foreground/80"><Clock class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not ready yet" />{sentence(entry.unavailable)}</p>
			{:else if command}
				<CommandBox text={command} label="the command that installs {entry.file}" class="mt-2 max-w-2xl" />
			{/if}
		</div>
	</div>
	{#if !entry.unavailable}
		<div class="no-print flex flex-wrap items-center gap-2 sm:justify-end {preview ? 'ps-15 sm:ps-0' : ''}">
			<Button href={href} download={savedName(entry.file)} data-sveltekit-reload variant="outline" size="sm">
				<Download aria-hidden="true" />Download<span class="sr-only"> {entry.file}</span>
			</Button>
			<CopyButton text={address} label="Copy link" what="the address of {entry.file}" />
		</div>
	{/if}
</li>
