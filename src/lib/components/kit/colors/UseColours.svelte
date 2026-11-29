<script lang="ts">
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { ExportEntry } from '#lib/exports.ts';

	/**
	 * The colours to take away: as plain CSS and for Tailwind, to copy (with a look at what is
	 * copied), and the theme and token files that hold them, with the reason where one cannot be
	 * had yet.
	 */
	let { css, tailwind, downloads, origin }: { css: string; tailwind: string; downloads: ExportEntry[]; origin: string } = $props();
	const command = (entry: ExportEntry) => entry.install?.replaceAll('{url}', `${origin}${at(entry.href)}`);

	const CODES = $derived([
		{ id: 'css', title: 'CSS variables', what: 'Light on :root and dark under .dark, the way shadcn/ui reads them.', label: 'Copy as CSS', text: css },
		{ id: 'tailwind', title: 'Tailwind 4', what: 'The same variables with the dark variant and @theme, so bg-primary follows the mode.', label: 'Copy as Tailwind', text: tailwind }
	]);
</script>

<div class="grid gap-6">
	<div class="grid gap-4 lg:grid-cols-2">
		{#each CODES as code (code.id)}
			<div class="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm">
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="min-w-0">
						<p class="font-medium">{code.title}</p>
						<p class="text-sm text-muted-foreground">{code.what}</p>
					</div>
					<CopyButton text={code.text} label={code.label} />
				</div>
				<!-- It scrolls, so it must take focus for the keyboard to scroll it. -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<pre class="max-h-56 overflow-auto rounded-md bg-muted p-3 font-mono text-[11px]/relaxed text-muted-foreground" tabindex="0" aria-label="{code.title}, as copied">{code.text}</pre>
			</div>
		{/each}
	</div>

	{#if downloads.length}
		<div>
			<p class="eyebrow text-muted-foreground">Files with the colours</p>
			<ul class="mt-2 grid gap-2 sm:grid-cols-2">
				{#each downloads as entry (entry.file)}
					<li class="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-border p-3">
						<div class="min-w-0">
							<p class="truncate font-mono text-sm">{entry.file}</p>
							<p class="text-sm text-muted-foreground">{entry.unavailable ?? entry.what}</p>
							{#if !entry.unavailable && command(entry)}
								<CopyButton text={command(entry)!} class="mt-2 block max-w-full rounded-md bg-muted px-2 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground">
									{#snippet children(copied)}<span class="block font-mono text-[11px] break-all" aria-live="polite">{copied ? 'Copied' : command(entry)}</span>{/snippet}
								</CopyButton>
							{/if}
						</div>
						{#if !entry.unavailable}
							<Button href={at(entry.href)} variant="outline" size="sm" download={entry.file.split('/').pop()}>Download</Button>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
