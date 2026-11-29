<script lang="ts">
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Trash from '@lucide/svelte/icons/trash';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { sourceFileUrl, type Source } from '#lib/intake.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import Found from './Found.svelte';
	import KindIcon from './KindIcon.svelte';
	import StatusBadge from './StatusBadge.svelte';
	import { detailLine, filePreview, readingTroubles, waitingLine } from './describe.ts';

	/**
	 * One source in the list: what it is, where reading stands, and what reading found. A failed
	 * source says why and can be read again; so does one that was read only in part (a few pages
	 * of a site, a model that could not read it, a login wall). Any source can be removed, after a
	 * second click.
	 */
	let { studio, source }: { studio: Studio; source: Source } = $props();

	let confirming = $state(false);
	const busy = $derived(studio.isBusy('sources'));
	const waiting = $derived(source.status === 'queued' || source.status === 'reading');
	const troubles = $derived(readingTroubles(source));
	const stored = $derived(filePreview(source));
	const preview = $derived(stored && at(stored));
	// The uploaded picture is the best thing to show until reading has found its own pictures.
	const showPreview = $derived(
		preview && (source.status !== 'read' || !(source.extract?.logos?.length || source.extract?.images?.length))
	);
	const isLink = (url: string | undefined): url is string => Boolean(url && /^https?:\/\//i.test(url));
</script>

<li
	class={[
		'grid min-w-0 grid-cols-1 gap-3 rounded-lg border-(length:--border-width) bg-card p-4 text-card-foreground transition-colors',
		source.status === 'failed' ? 'border-destructive/40' : 'border-border'
	]}
	aria-busy={waiting}
>
	<div class="flex items-start gap-3">
		<span class="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
			<KindIcon kind={source.kind} />
		</span>
		<div class="min-w-0 flex-1">
			<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
				<p class="min-w-0 truncate font-medium" title={source.name}>{source.name}</p>
				<StatusBadge status={source.status} />
			</div>
			<p class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
				<span>{detailLine(source)}</span>
				{#if isLink(source.url)}
					<a class="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline" href={source.url} target="_blank" rel="noopener noreferrer">
						Open<ExternalLink class="size-3" aria-hidden="true" /><span class="sr-only">{source.url}</span>
					</a>
				{/if}
				{#if isLink(source.guidelineUrl)}
					<a class="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline" href={source.guidelineUrl} target="_blank" rel="noopener noreferrer">
						Guidelines<ExternalLink class="size-3" aria-hidden="true" />
					</a>
				{/if}
				{#if source.captureId}
					<a class="underline-offset-2 hover:text-foreground hover:underline" href={at(`/capture/${encodeURIComponent(source.captureId)}`)}>See the capture</a>
				{/if}
				{#if source.file && !preview}
					<a class="underline-offset-2 hover:text-foreground hover:underline" href={at(sourceFileUrl(source.id, source.file.path))} target="_blank" rel="noopener noreferrer">
						Open the file
					</a>
				{/if}
			</p>
		</div>
		<div class="flex shrink-0 items-center gap-1">
			{#if confirming}
				<Button
					variant="destructive"
					size="sm"
					disabled={busy}
					onclick={async () => {
						await studio.removeSource(source.id);
						confirming = false;
					}}>Remove</Button
				>
				<Button variant="ghost" size="sm" onclick={() => (confirming = false)}>Keep</Button>
			{:else}
				{#if !waiting}
					<Button
						variant="ghost"
						size="icon-sm"
						disabled={busy}
						title="Read again"
						aria-label="Read {source.name} again"
						onclick={() => studio.rereadSource(source.id)}
					>
						<RefreshCw />
					</Button>
				{/if}
				<Button
					variant="ghost"
					size="icon-sm"
					disabled={busy}
					title="Remove"
					aria-label="Remove {source.name}"
					onclick={() => (confirming = true)}
				>
					<Trash />
				</Button>
			{/if}
		</div>
	</div>

	{#if confirming}
		<p class="text-xs text-muted-foreground">
			Removes the source and its files. Decisions already adopted from it stay as they are.
		</p>
	{/if}

	{#if source.status === 'failed'}
		<div class="flex flex-wrap items-center gap-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
			<p class="min-w-0 flex-1">{source.error || 'It could not be read.'}</p>
			<Button variant="outline" size="sm" disabled={busy} onclick={() => studio.rereadSource(source.id)}>
				<RefreshCw />Read again
			</Button>
		</div>
	{:else if waiting}
		<p class="text-sm text-muted-foreground">{waitingLine(source)}</p>
	{:else if source.extract}
		{#if source.extract.summary}<p class="text-sm">{source.extract.summary}</p>{/if}
		{#if troubles.length}
			<div class="grid gap-2 rounded-md border-(length:--border-width) border-destructive/30 bg-destructive/5 px-3 py-2 text-sm" role="note">
				<p class="flex items-center gap-1.5 font-medium">
					<TriangleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />Read only in part
				</p>
				<ul class="grid gap-1">
					{#each troubles as trouble, i (i)}<li class="text-muted-foreground">{trouble}</li>{/each}
				</ul>
				<div>
					<Button variant="outline" size="sm" disabled={busy} onclick={() => studio.rereadSource(source.id)}>
						<RefreshCw />Read again
					</Button>
				</div>
			</div>
		{/if}
		<Found {source} extract={source.extract} hideNotes={troubles} />
	{/if}

	{#if showPreview}
		<a
			href={preview}
			target="_blank"
			rel="noopener noreferrer"
			class={[
				'flex h-24 w-full max-w-56 items-center justify-center rounded-md border-(length:--border-width) border-border p-3',
				source.kind === 'logo' ? 'bg-background dark:bg-foreground' : 'bg-muted'
			]}
		>
			<img src={preview} alt="{source.name}, as uploaded" class="max-h-full max-w-full object-contain" />
		</a>
	{/if}
</li>
