<script lang="ts">
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Upload from '@lucide/svelte/icons/upload';
	import { at } from '#lib/at.ts';
	import type { Draft } from '#lib/brand.ts';
	import { mediaOf, type MediaItem } from '#lib/components/kit/media/media.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { onMount } from 'svelte';
	import { FIELD } from '../steps/field.ts';
	import { picturesAvailable } from '../steps/suggest.ts';
	import { FORMAT_NAMES, FORMATS, inPlace, madeAgain, mayGenerate, notMade, subjectsOf, type Format } from './pictures.ts';

	/**
	 * "Pictures in this style", under a decided imagery. A brand from an idea can have a first set
	 * generated in the style, see them appear, make one again with a note, remove one, or upload
	 * its own instead. A brand that exists only shows its own pictures and takes uploads: it is
	 * never offered generated ones. Pictures are files from outside, so only ever an `<img>`.
	 */
	let { studio, draft }: { studio: Studio; draft: Draft } = $props();

	const uid = $props.id();
	// Whether the server has an image model at all; the state does not say. Until it is known, the form is offered.
	let model = $state<boolean | undefined>(undefined);
	onMount(async () => {
		model = await picturesAvailable();
	});
	const fresh = $derived(mayGenerate(draft));
	const canMake = $derived(fresh && model !== false);
	// Pictures made again in this visit, by id: the place of the one each replaced.
	let places = $state<Record<string, number>>({});
	const pictures = $derived(inPlace(mediaOf(studio.state.sources).filter((item) => item.kind === 'image'), places));
	const SHOWN = 12;
	// The waiting tiles take the shape asked for, so the grid does not jump when the pictures arrive.
	const ASPECT: Record<Format, string> = { '3:2': 'aspect-[3/2]', '1:1': 'aspect-square', '4:5': 'aspect-[4/5]', '16:9': 'aspect-video', '9:16': 'aspect-[9/16]' };

	let count = $state(3);
	let format = $state<Format>('3:2');
	let subjects = $state('');
	let making = $state(0);
	let redoing = $state<string | null>(null);
	let change = $state('');
	let open = $state<string | null>(null);
	let problem = $state<string | null>(null);
	let fileInput = $state<HTMLInputElement>();

	const wanted = $derived(subjectsOf(subjects));
	const n = $derived(wanted.length || count);
	const busy = $derived(studio.isBusy('generate_pictures') || studio.isBusy('redo_picture'));
	const uploading = $derived(studio.isBusy('sources'));

	async function generate() {
		problem = null;
		const asked = n;
		making = asked;
		try {
			const result = await studio.act('generate_pictures', wanted.length ? { subjects: wanted, format } : { count, format });
			problem = result ? notMade(result.text) : studio.error;
			if (result && !problem) subjects = '';
			// The tool's reply is written for a model (ids, addresses, what to do next); the person needs a line.
			if (result) studio.notice = problem ? 'Some pictures were made; see below why the others were not.' : `Made ${asked} picture${asked === 1 ? '' : 's'} in ${draft.name}’s imagery style.`;
		} finally {
			making = 0;
		}
	}

	async function redo(item: MediaItem) {
		problem = null;
		redoing = item.sourceId;
		const at = pictures.findIndex((entry) => entry.sourceId === item.sourceId);
		try {
			const result = await studio.act('redo_picture', { id: item.sourceId, ...(change.trim() && { change: change.trim() }) });
			problem = result ? null : studio.error;
			if (result) {
				const made = madeAgain(result.text);
				if (made && at >= 0) places = { ...places, [made]: at };
				studio.notice = 'Made it again, in the same place.';
				open = null;
				change = '';
			}
		} finally {
			redoing = null;
		}
	}

	async function upload(files: FileList | null) {
		if (!files?.length) return;
		problem = null;
		await studio.upload([...files], 'image');
		if (fileInput) fileInput.value = '';
	}
</script>

<section class="grid gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground" aria-labelledby="{uid}-title">
	<div class="grid gap-1">
		<h3 id="{uid}-title" class="heading text-lg">{pictures.length ? `${draft.name}’s pictures, kept here` : 'Pictures in this style'}</h3>
		<p class="max-w-[68ch] text-sm text-pretty text-muted-foreground">
			{#if canMake}
				{pictures.length
					? 'Keep the ones that fit, make one again with a note, or replace them with your own.'
					: `${draft.name} has no pictures yet. An image model can make a first set in this style, with the brand’s colours and mood; or upload your own.`}
			{:else if fresh}
				{pictures.length ? 'Keep the ones that fit, or replace them with your own.' : `${draft.name} has no pictures yet.`}
				This server has no image model, so none can be generated here: upload a few in this style, so it is shown and not only described.
			{:else}
				{pictures.length
					? `${draft.name}’s own pictures, from its material.`
					: `No pictures of ${draft.name} yet. Upload a few the brand uses, so the style is shown and not only described.`}
				Generated pictures are not offered for a brand that exists: its own photography should not sit next to them.
			{/if}
		</p>
	</div>

	{#if pictures.length || making}
		<ul class="grid grid-cols-1 gap-3 min-[30rem]:grid-cols-2 @3xl/steps:grid-cols-3" aria-label="Pictures" aria-busy={making > 0}>
			{#each pictures.slice(0, SHOWN) as item (item.key)}
				<li class="grid content-start overflow-hidden rounded-lg border-(length:--border-width) border-border bg-background">
					<div class="relative bg-muted">
						<img
							src={at(item.src)}
							alt={item.alt}
							width={item.width}
							height={item.height}
							loading="lazy"
							decoding="async"
							class={['block h-auto w-full transition-opacity', redoing === item.sourceId && 'opacity-50']}
						/>
						{#if redoing === item.sourceId}
							<span class="absolute inset-0 grid place-items-center text-sm font-medium">
								<span class="inline-flex items-center gap-2 rounded-md bg-background/90 px-2.5 py-1 shadow-sm"
									><LoaderCircle class="size-4 animate-spin" aria-hidden="true" />Making it again…</span
								>
							</span>
						{/if}
					</div>
					<div class="grid gap-2 p-3">
						<div class="flex items-start justify-between gap-2">
							<p class="min-w-0 text-sm/5 font-medium">{item.title}</p>
							{#if item.generated}<Badge variant="outline" class="text-muted-foreground">Generated</Badge>{/if}
						</div>
						{#if fresh && (item.generated || item.uploaded)}
							{#if open === item.sourceId && item.generated}
								<form
									class="grid gap-2"
									onsubmit={(event) => {
										event.preventDefault();
										void redo(item);
									}}
								>
									<Label for="{uid}-change-{item.sourceId}" class="text-xs">What should change? (optional)</Label>
									<Input id="{uid}-change-{item.sourceId}" bind:value={change} placeholder="Closer, and more worn" disabled={busy} />
									<div class="flex flex-wrap gap-2">
										<Button type="submit" size="sm" disabled={busy}><RefreshCw aria-hidden="true" />Make it again</Button>
										<Button type="button" size="sm" variant="ghost" onclick={() => (open = null)} disabled={redoing === item.sourceId}>Cancel</Button>
									</div>
								</form>
							{:else}
								<div class="flex flex-wrap gap-1">
									{#if item.generated && canMake}
										<Button
											size="sm"
											variant="outline"
											disabled={busy}
											onclick={() => ((open = item.sourceId), (change = ''))}><RefreshCw aria-hidden="true" />Redo</Button
										>
									{/if}
									<Button
										size="sm"
										variant="ghost"
										disabled={busy || uploading}
										aria-label="Remove {item.title}"
										onclick={() => studio.removeSource(item.sourceId)}><Trash2 aria-hidden="true" />Remove</Button
									>
								</div>
							{/if}
						{/if}
					</div>
				</li>
			{/each}
			{#each { length: making } as _, i (i)}
				<li class="grid {ASPECT[format]} place-items-center rounded-lg border-(length:--border-width) border-dashed border-border bg-muted/60 text-sm text-muted-foreground">
					<span class="inline-flex items-center gap-2"><LoaderCircle class="size-4 animate-spin" aria-hidden="true" />Making picture {i + 1} of {making}…</span>
				</li>
			{/each}
		</ul>
		{#if pictures.length > SHOWN}
			<p class="text-xs text-muted-foreground">{pictures.length - SHOWN} more in the kit’s imagery page.</p>
		{/if}
	{/if}

	{#if problem}
		<p class="text-sm text-destructive" role="alert">{problem}</p>
	{/if}

	{#if canMake}
		<form
			class="grid gap-3 border-t border-border pt-4"
			onsubmit={(event) => {
				event.preventDefault();
				void generate();
			}}
		>
			<div class="grid gap-1.5">
				<Label for="{uid}-subjects">What should they show? (optional, one per line)</Label>
				<textarea
					id="{uid}-subjects"
					bind:value={subjects}
					rows="2"
					class={FIELD}
					placeholder="Left empty, the subjects come from what {draft.name} does and who it is for."
					disabled={busy}
				></textarea>
			</div>
			<div class="flex flex-wrap items-end gap-3">
				{#if !wanted.length}
					<div class="grid gap-1.5">
						<Label for="{uid}-count">How many</Label>
						<select id="{uid}-count" bind:value={count} class={[FIELD, 'h-9 w-20 py-1']} disabled={busy}>
							{#each [1, 2, 3, 4] as option (option)}<option value={option}>{option}</option>{/each}
						</select>
					</div>
				{/if}
				<div class="grid gap-1.5">
					<Label for="{uid}-format">Shape</Label>
					<select id="{uid}-format" bind:value={format} class={[FIELD, 'h-9 w-auto py-1']} disabled={busy}>
						{#each FORMATS as option (option)}<option value={option}>{FORMAT_NAMES[option]}</option>{/each}
					</select>
				</div>
				<Button type="submit" disabled={busy || wanted.length > 4}>
					{#if making}<LoaderCircle class="animate-spin" aria-hidden="true" />{:else}<Sparkles aria-hidden="true" />{/if}
					{making ? 'Making…' : `Generate ${n} picture${n === 1 ? '' : 's'}`}
				</Button>
				<Button type="button" variant="outline" disabled={uploading || busy} onclick={() => fileInput?.click()}>
					<Upload aria-hidden="true" />Upload your own
				</Button>
			</div>
			<p class="text-xs text-muted-foreground">
				{wanted.length > 4 ? 'Four at most at a time.' : 'Each takes about fifteen seconds and costs a little; they are made at once.'}
				No text, logos or real people are put in them.
			</p>
		</form>
	{:else}
		<div class="flex flex-wrap items-center gap-3 border-t border-border pt-4">
			<Button type="button" variant="outline" disabled={uploading} onclick={() => fileInput?.click()}>
				{#if uploading}<LoaderCircle class="animate-spin" aria-hidden="true" />{:else}<ImagePlus aria-hidden="true" />{/if}Upload pictures
			</Button>
			<p class="text-xs text-muted-foreground">Photos or illustrations the brand uses, up to 40 MB each.</p>
		</div>
	{/if}

	<input
		bind:this={fileInput}
		type="file"
		multiple
		accept=".jpg,.jpeg,.png,.webp,.gif,.avif"
		class="sr-only"
		tabindex="-1"
		aria-hidden="true"
		onchange={(event) => upload((event.currentTarget as HTMLInputElement).files)}
	/>
</section>
