<script lang="ts">
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Look } from '#lib/theme.ts';
	import { cn } from '#lib/utils.ts';
	import Ground from './Ground.svelte';
	import type { Version } from './versions.ts';

	/** One version of the logo: a preview on the ground it is made for, what it is for, and its download. */
	let { version, look, origin, name }: { version: Version; look: Look; origin: string; name: string } = $props();

	// Tiny icons are shown larger than life, with their pixels kept sharp, so they can be judged.
	const tiny = $derived(/favicon-32|\.ico$/.test(version.file));
	const href = $derived(at(version.href));
	const fileName = $derived(version.file.split('/').pop() ?? version.file);
</script>

<article
	class={cn(
		'flex break-inside-avoid flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm',
		version.wide && 'sm:col-span-2'
	)}
>
	{#if version.preview}
		<Ground {look} ground={version.ground} class={cn('border-b border-border', version.wide ? 'p-4 sm:p-6' : 'h-40 p-6')}>
			<img
				src={href}
				alt="{name} logo: {version.title}"
				class={cn(
					'max-w-full object-contain',
					// An SVG carries its own small width and height (Linear's 88 by 22): it fills the tile instead.
					tiny ? 'size-16 [image-rendering:pixelated]' : version.wide ? 'w-full rounded-md shadow-sm' : /\.svg$/i.test(version.file) ? 'h-full w-full object-contain' : 'max-h-28 w-auto',
					version.ground === 'none' && !version.wide && 'rounded-lg shadow-sm'
				)}
			/>
		</Ground>
	{/if}
	<div class="flex flex-1 flex-col gap-3 p-4">
		<div>
			<h3 class="font-medium">{version.title}</h3>
			<p class="mt-1 text-sm text-muted-foreground">{version.use}</p>
		</div>
		<p class="mt-auto flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-muted-foreground">
			<span>{fileName}</span>
			{#if version.size}<span>{version.size}</span>{/if}
		</p>
		{#if version.unavailable}
			<!-- The pack could not make it (a one-colour version of a raster logo): say why, offer nothing broken. -->
			<p class="text-sm text-muted-foreground"><span class="font-medium text-foreground">Not in the pack:</span> {version.unavailable}</p>
		{:else}
			<div class="no-print flex flex-wrap items-center gap-2">
				<Button {href} download={fileName} variant="outline" size="sm">Download</Button>
				<CopyButton text="{origin}{href}" label="Copy address" />
			</div>
		{/if}
	</div>
</article>
