<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import Play from '@lucide/svelte/icons/play';
	import X from '@lucide/svelte/icons/x';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { sizeOf, type MediaItem } from './media.ts';

	/**
	 * The brand's own pictures and films. Tiles keep each picture's proportions; a click opens it
	 * large, where the arrow keys step through and Escape closes. Every item can be downloaded as
	 * the file it is. Files came from outside, so they are only ever the source of `<img>` and
	 * `<video>`.
	 */
	let { items }: { items: MediaItem[] } = $props();

	type Filter = 'all' | 'image' | 'video';
	let filter = $state<Filter>('all');
	let from = $state<string>('');
	let showAll = $state(false);
	const FIRST = 24;

	const images = $derived(items.filter((item) => item.kind === 'image').length);
	const videos = $derived(items.length - images);
	const sourcesWithMedia = $derived([...new Map(items.map((item) => [item.sourceId, item.sourceName])).entries()]);
	const shown = $derived(items.filter((item) => (filter === 'all' || item.kind === filter) && (!from || item.sourceId === from)));
	const visible = $derived(showAll ? shown : shown.slice(0, FIRST));

	let dialog = $state<HTMLDialogElement>();
	let open = $state<number>(-1);
	const current = $derived(open >= 0 ? shown[open] : undefined);

	function view(index: number) {
		open = index;
		if (!dialog?.open) dialog?.showModal();
	}
	function step(by: number) {
		if (!shown.length) return;
		open = (open + by + shown.length) % shown.length;
	}
	function keys(event: KeyboardEvent) {
		if (event.key === 'ArrowRight') step(1);
		else if (event.key === 'ArrowLeft') step(-1);
		else return;
		event.preventDefault();
	}

	// A generated picture says so, quietly, wherever it is shown: it is not the brand's own photography.
	const caption = (item: MediaItem) =>
		[item.generated ? 'Generated' : item.uploaded ? 'Uploaded' : item.sourceName, sizeOf(item)].filter(Boolean).join(' · ');

	const chip = (active: boolean) =>
		[
			'inline-flex h-8 items-center gap-1.5 rounded-full border-(length:--border-width) px-3 text-sm transition-colors',
			active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-accent hover:text-accent-foreground'
		];
</script>

{#if images && videos || sourcesWithMedia.length > 1}
	<div class="no-print mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Show">
		{#if images && videos}
			<button type="button" class={chip(filter === 'all')} aria-pressed={filter === 'all'} onclick={() => (filter = 'all')}>All <span class="opacity-70">{items.length}</span></button>
			<button type="button" class={chip(filter === 'image')} aria-pressed={filter === 'image'} onclick={() => (filter = 'image')}>Pictures <span class="opacity-70">{images}</span></button>
			<button type="button" class={chip(filter === 'video')} aria-pressed={filter === 'video'} onclick={() => (filter = 'video')}>Films <span class="opacity-70">{videos}</span></button>
		{/if}
		{#if sourcesWithMedia.length > 1}
			<label class="ms-auto flex items-center gap-2 text-sm text-muted-foreground">
				From
				<select
					class="h-8 max-w-56 truncate rounded-md border-(length:--border-width) border-input bg-background px-2 text-sm text-foreground"
					bind:value={from}
				>
					<option value="">every source</option>
					{#each sourcesWithMedia as [id, name] (id)}<option value={id}>{name}</option>{/each}
				</select>
			</label>
		{/if}
	</div>
{/if}

<ul class="columns-1 gap-4 min-[30rem]:columns-2 lg:columns-3" aria-label="Pictures and films">
	{#each visible as item, index (item.key)}
		<li class="mb-4 break-inside-avoid">
			<figure class="overflow-hidden rounded-lg border-(length:--border-width) border-border bg-card text-card-foreground shadow-sm">
				<button
					type="button"
					class="group relative block w-full cursor-zoom-in bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
					onclick={() => view(index)}
					aria-label={`Open ${item.kind === 'video' ? 'film' : 'picture'}: ${item.title}`}
				>
					{#if item.kind === 'image'}
						<!-- The tile takes the small copy where the reading made one; the large view and the download take the file itself. -->
						<img
							src={at(item.preview ?? item.src)}
							alt={item.alt}
							width={item.width}
							height={item.height}
							loading="lazy"
							decoding="async"
							class="block h-auto w-full transition-[scale,opacity] group-hover:scale-[1.02]"
						/>
					{:else}
						{#if item.poster}
							<img src={at(item.poster)} alt={item.alt} width={item.width} height={item.height} loading="lazy" class="block h-auto w-full" />
						{:else}
							<video src={at(item.src)} preload="metadata" muted playsinline class="block aspect-video h-auto w-full object-cover" aria-hidden="true"></video>
						{/if}
						<span class="absolute inset-0 grid place-items-center">
							<span class="grid size-12 place-items-center rounded-full bg-background/90 text-foreground shadow-md transition-[scale] group-hover:scale-110">
								<Play class="size-5 translate-x-px" />
							</span>
						</span>
					{/if}
				</button>
				<figcaption class="flex items-start justify-between gap-3 p-3">
					<div class="min-w-0">
						<p class="truncate text-sm font-medium" title={item.title}>{item.title}</p>
						<p class="truncate text-xs text-muted-foreground">{caption(item)}</p>
					</div>
					<a
						class="no-print inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
						href={at(item.src)}
						download={item.download}
						title={`Download ${item.download}`}
						aria-label={`Download ${item.download}`}><Download class="size-4" /></a
					>
				</figcaption>
			</figure>
		</li>
	{/each}
</ul>

{#if shown.length > FIRST}
	<div class="no-print mt-2 flex justify-center">
		<Button variant="outline" onclick={() => (showAll = !showAll)}>
			{showAll ? 'Show fewer' : `Show all ${shown.length}`}
		</Button>
	</div>
{/if}

<dialog
	bind:this={dialog}
	class="m-auto max-h-[calc(100dvh-2rem)] w-[min(72rem,calc(100vw-2rem))] max-w-none overflow-hidden rounded-xl border-(length:--border-width) border-border bg-background p-0 text-foreground shadow-lg backdrop:bg-background/80 backdrop:backdrop-blur-sm"
	aria-label={current ? current.title : 'Picture'}
	onclose={() => (open = -1)}
	onkeydown={keys}
	onclick={(event) => {
		// A click on the dark surround, not on the picture or the bar, closes it.
		if (event.target === dialog) dialog?.close();
	}}
>
	{#if current}
		<div class="flex max-h-[calc(100dvh-2rem)] flex-col">
			<div class="flex items-center gap-3 border-b border-border px-4 py-3">
				<div class="min-w-0 flex-1">
					<p class="truncate font-medium">{current.title}</p>
					<p class="truncate text-sm text-muted-foreground">
						{[current.generated ? 'Generated by an image model in the brand’s style' : current.sourceName, current.where, sizeOf(current)]
							.filter(Boolean)
							.join(' · ')}
					</p>
				</div>
				<span class="hidden text-sm text-muted-foreground sm:inline">{open + 1} of {shown.length}</span>
				<Button variant="outline" size="sm" href={at(current.src)} download={current.download}><Download /> Download</Button>
				<Button variant="ghost" size="icon-sm" aria-label="Close" onclick={() => dialog?.close()}><X /></Button>
			</div>
			<div class="relative grid min-h-0 flex-1 place-items-center bg-muted">
				{#key current.key}
					{#if current.kind === 'image'}
						<img src={at(current.src)} alt={current.alt} class="max-h-[calc(100dvh-8rem)] w-auto max-w-full object-contain" />
					{:else}
						<!-- svelte-ignore a11y_media_has_caption: a brand film comes without captions; its name is the dialog's label -->
						<video
							src={at(current.src)}
							poster={current.poster && at(current.poster)}
							controls
							autoplay
							playsinline
							class="max-h-[calc(100dvh-8rem)] w-auto max-w-full"
						></video>
					{/if}
				{/key}
				{#if shown.length > 1}
					<Button variant="secondary" size="icon" class="absolute start-3 top-1/2 -translate-y-1/2 rounded-full shadow-md" aria-label="Previous" onclick={() => step(-1)}><ChevronLeft /></Button>
					<Button variant="secondary" size="icon" class="absolute end-3 top-1/2 -translate-y-1/2 rounded-full shadow-md" aria-label="Next" onclick={() => step(1)}><ChevronRight /></Button>
				{/if}
			</div>
		</div>
	{/if}
</dialog>
