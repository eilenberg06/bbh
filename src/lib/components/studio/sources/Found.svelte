<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Info from '@lucide/svelte/icons/info';
	import Play from '@lucide/svelte/icons/play';
	import { at } from '#lib/at.ts';
	import { sourceFileUrl, type Extract, type Source } from '#lib/intake.ts';
	import FontSample from './FontSample.svelte';
	import { safeHex, shapeLabels } from './describe.ts';

	/**
	 * What reading a source found, shown as itself: the colours as swatches, the typefaces set in
	 * their own files where there are some, logos and pictures as `<img>`, a film as its poster, the
	 * pages of a PDF as small thumbnails apart from the pictures. A picture with a preview copy is
	 * shown by its preview, and the preview never as a picture of its own. The text read folds away;
	 * the notes do not, since they say what to do. Every part is optional, as in `Extract`.
	 */
	let { source, extract, hideNotes = [] }: { source: Source; extract: Extract; hideNotes?: string[] } = $props();
	/** Notes the row already shows as where reading fell short. */
	const notes = $derived((extract.notes ?? []).filter((note) => !hideNotes.includes(note)));

	const file = (path: string) => at(sourceFileUrl(source.id, path));
	const colors = $derived(
		(extract.colors ?? []).flatMap((color) => {
			const hex = safeHex(color.hex);
			return hex ? [{ ...color, hex }] : [];
		})
	);
	const shownColors = $derived(colors.slice(0, 12));
	const previews = $derived(new Set((extract.images ?? []).flatMap((image) => (image.preview ? [image.preview] : []))));
	const images = $derived((extract.images ?? []).filter((image) => !previews.has(image.file)));
	const pages = $derived(extract.pages ?? []);
	const shownPages = $derived(pages.slice(0, 8));
	const shownImages = $derived(images.slice(0, 6));
	const shape = $derived(shapeLabels(extract));
	const headlines = $derived((extract.copy?.headlines ?? []).slice(0, 2));
	const facts = $derived(extract.facts);
	// A pasted text is the source itself; showing it again as "text read" would say nothing new.
	const textShown = $derived(source.kind === 'text' ? (source.text ?? extract.text) : extract.text);
	const words = $derived(textShown ? textShown.split(/\s+/).filter(Boolean).length : 0);
</script>

<div class="grid min-w-0 grid-cols-1 gap-3 text-sm">
	{#if facts?.name || facts?.tagline || facts?.description}
		<div class="grid gap-0.5">
			{#if facts.name}<p class="font-medium">{facts.name}</p>{/if}
			{#if facts.tagline}<p class="text-muted-foreground">“{facts.tagline}”</p>{/if}
			{#if facts.description}<p class="line-clamp-2 text-muted-foreground">{facts.description}</p>{/if}
		</div>
	{/if}

	{#if shownColors.length}
		<ul class="flex flex-wrap gap-1.5" aria-label="Colours">
			{#each shownColors as color, i (i)}
				<li
					class="group relative size-8 rounded-md border-(length:--border-width) border-border shadow-xs"
					style="background-color: {color.hex}"
					title="{color.hex.toUpperCase()}{color.name ? `, ${color.name}` : ''}: {color.where}{color.share
						? ` (${Math.round(color.share * 100)}%)`
						: ''}"
				>
					<span class="sr-only">{color.hex.toUpperCase()} {color.name ?? ''}, {color.where}</span>
				</li>
			{/each}
			{#if colors.length > shownColors.length}
				<li class="grid h-8 place-items-center px-1 text-xs text-muted-foreground">+{colors.length - shownColors.length}</li>
			{/if}
		</ul>
	{/if}

	{#if extract.fonts?.length}
		<ul class="flex flex-wrap gap-1.5" aria-label="Typefaces">
			{#each extract.fonts as font, i (i)}
				<li class="max-w-full">
					<FontSample
						family={font.family}
						url={font.file ? file(font.file) : undefined}
						detail={[font.role, font.weights.length ? font.weights.join(' ') : ''].filter(Boolean).join(' · ') || font.where}
					/>
				</li>
			{/each}
		</ul>
	{/if}

	{#if extract.logos?.length}
		<ul class="flex flex-wrap gap-2" aria-label="Logos">
			{#each extract.logos as logo, i (i)}
				<li>
					<a
						href={file(logo.file)}
						target="_blank"
						rel="noopener noreferrer"
						class={[
							'flex h-16 w-28 items-center justify-center rounded-md border-(length:--border-width) border-border p-2 transition-colors hover:border-ring',
							logo.onDark ? 'bg-foreground dark:bg-background' : 'bg-background dark:bg-foreground'
						]}
						title="{logo.kind === 'unknown' ? 'Logo' : logo.kind}, {logo.format === 'svg' ? 'vector' : 'raster'}{logo.width
							? `, ${logo.width} × ${logo.height}`
							: ''}"
					>
						<img src={file(logo.file)} alt="Logo found in {source.name}" class="max-h-full max-w-full object-contain" />
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	{#if shownImages.length}
		<ul class="grid grid-cols-3 gap-1.5 sm:grid-cols-6" aria-label="Pictures">
			{#each shownImages as image, i (i)}
				<li class="relative">
					<a href={file(image.file)} target="_blank" rel="noopener noreferrer" class="block overflow-hidden rounded-md bg-muted">
						<img
							src={file(image.preview ?? image.file)}
							alt={image.alt || `Picture ${i + 1} from ${source.name}`}
							class="aspect-square w-full object-cover transition-transform hover:scale-105"
						/>
					</a>
					{#if i === shownImages.length - 1 && images.length > shownImages.length}
						<span class="pointer-events-none absolute inset-0 grid place-items-center rounded-md bg-background/70 text-sm font-medium">
							+{images.length - shownImages.length}
						</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if shownPages.length}
		<ul class="flex flex-wrap gap-1.5" aria-label="Pages">
			{#each shownPages as page, i (i)}
				<li>
					<a
						href={file(page.file)}
						target="_blank"
						rel="noopener noreferrer"
						class="block overflow-hidden rounded-sm border-(length:--border-width) border-border bg-background transition-colors hover:border-ring"
						title={page.where}
					>
						<img src={file(page.preview ?? page.file)} alt={page.alt || `Page ${i + 1} of ${source.name}`} class="h-20 w-auto object-contain" loading="lazy" />
					</a>
				</li>
			{/each}
			{#if pages.length > shownPages.length}
				<li class="grid h-20 place-items-center px-1 text-xs text-muted-foreground">+{pages.length - shownPages.length}</li>
			{/if}
		</ul>
	{/if}

	{#if extract.videos?.length}
		<ul class="flex flex-wrap gap-2" aria-label="Videos">
			{#each extract.videos as video, i (i)}
				<li>
					<a
						href={file(video.file)}
						target="_blank"
						rel="noopener noreferrer"
						class="relative grid h-20 w-32 place-items-center overflow-hidden rounded-md bg-muted"
					>
						{#if video.poster}
							<img src={file(video.poster)} alt="Poster frame of a film from {source.name}" class="absolute inset-0 size-full object-cover" />
						{/if}
						<span class="relative grid size-8 place-items-center rounded-full bg-background/85 shadow-sm">
							<Play class="size-4" aria-hidden="true" />
						</span>
						{#if video.seconds}
							<span class="absolute right-1 bottom-1 rounded-sm bg-background/85 px-1 text-[11px] tabular-nums">
								{Math.floor(video.seconds / 60)}:{String(Math.round(video.seconds % 60)).padStart(2, '0')}
							</span>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	{#if headlines.length || shape.length}
		<div class="flex flex-wrap items-center gap-1.5">
			{#each headlines as line, i (i)}
				<span class="max-w-full truncate rounded-md bg-muted px-2 py-1 text-xs">“{line}”</span>
			{/each}
			{#each shape as label, i (i)}
				<span class="rounded-md border-(length:--border-width) border-border px-2 py-1 text-xs text-muted-foreground">{label}</span>
			{/each}
		</div>
	{/if}

	{#if notes.length}
		<!-- Notes say what to do (a login wall, a logo only as a picture), so they are never folded away. -->
		<ul class="grid gap-1" aria-label="Notes">
			{#each notes as note, i (i)}
				<li class="flex gap-1.5 text-xs text-muted-foreground">
					<Info class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{note}
				</li>
			{/each}
		</ul>
	{/if}

	{#if textShown}
		<details class="group">
			<summary
				class="inline-flex cursor-pointer list-none items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden"
			>
				<ChevronDown class="size-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
				Show the text ({words} word{words === 1 ? '' : 's'})
			</summary>
			<p class="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs leading-relaxed whitespace-pre-line">{textShown}</p>
		</details>
	{/if}
</div>
