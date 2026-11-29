<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { kindOfFile, SOURCE_NAMES, type SourceKind } from '#lib/intake.ts';
	import { at } from '#lib/at.ts';
	import { fontFaceCss, fontsHref, lookOf } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	/**
	 * The upload page of a one-time link: the person drops files, sees what each will be read as
	 * (a picture may be a logo instead), and sends them in one go. In the brand's look so far.
	 * Works without JavaScript as a plain form; with it, files can be dropped, added in several
	 * goes, removed again and given a kind.
	 */
	let { data, form }: PageProps = $props();

	const look = $derived(data.look ?? lookOf(null));
	// As in `Chrome`: Google's stylesheet when a face is there, rules from checked parts for the brand's own files.
	const href = $derived(fontsHref([look]));
	const faces = $derived(fontFaceCss([look], at));

	type Picked = { file: File; kind: SourceKind | undefined; key: string };

	let picked = $state<Picked[]>([]);
	let ready = $state(false);
	let over = $state(false);
	let sending = $state(false);
	let failure = $state('');
	let input = $state<HTMLInputElement | null>(null);

	$effect(() => {
		ready = true;
		// Files chosen before the page was ready to listen are still in the input.
		if (input?.files?.length) {
			add(input.files);
			input.value = '';
		}
	});

	const PICTURES: SourceKind[] = ['image', 'logo'];

	/** What a file is taken as at first: its own kind, or the link's where a picture may be either. */
	function firstKind(file: File): SourceKind | undefined {
		const own = kindOfFile(file.name, file.type);
		const asked = data.kind as SourceKind | null;
		return asked && PICTURES.includes(asked) && own && PICTURES.includes(own) ? asked : own;
	}

	const problem = (entry: Picked) =>
		!entry.kind
			? 'This kind of file cannot be read. Use a PDF, an image, an SVG, a video, a font file or a text file.'
			: entry.file.size > data.maxUpload
				? `Larger than ${data.maxUpload / 1024 / 1024} MB, the most one file may be.`
				: entry.file.size === 0
					? 'The file is empty.'
					: '';

	const sendable = $derived(picked.filter((entry) => !problem(entry)));
	// The server takes only so much in one request; a batch over it would not arrive at all.
	const total = $derived(sendable.reduce((sum, entry) => sum + entry.file.size, 0));
	const tooMuch = $derived(data.maxBatch !== null && total > data.maxBatch);

	function add(files: FileList | File[] | null | undefined) {
		failure = '';
		for (const file of files ?? []) {
			const key = `${file.name}:${file.size}:${file.lastModified}`;
			if (picked.some((entry) => entry.key === key)) continue;
			picked.push({ file, kind: firstKind(file), key });
		}
	}

	function drop(event: DragEvent) {
		event.preventDefault();
		over = false;
		add(event.dataTransfer?.files);
	}

	const size = (bytes: number) =>
		bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : bytes >= 1e3 ? `${Math.round(bytes / 1e3)} KB` : `${bytes} byte${bytes === 1 ? '' : 's'}`;

	const until = $derived(
		data.expiresAt ? new Date(data.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
	);

	const submit: SubmitFunction = ({ formData, cancel }) => {
		formData.delete('file');
		formData.delete('kind');
		if (!sendable.length) {
			failure = picked.length ? 'None of these files can be sent; see the notes beside them.' : 'Choose at least one file.';
			cancel();
			return;
		}
		if (tooMuch) {
			failure = `Together these are ${size(total)}; this link takes at most ${size(data.maxBatch ?? 0)} at once. Remove some, send the rest, and ask Claude for a new link for the others.`;
			cancel();
			return;
		}
		for (const entry of sendable) {
			formData.append('file', entry.file);
			formData.append('kind', entry.kind ?? '');
		}
		sending = true;
		failure = '';
		return async ({ result, update }) => {
			sending = false;
			if (result.type === 'error') {
				// Most likely the request was larger than the server takes in one go.
				failure = 'The files did not arrive. If they are large, send fewer at a time.';
				return;
			}
			if (result.type === 'success') picked = [];
			await update();
		};
	};

	const STATUS: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' }> = {
		read: { label: 'Read', variant: 'default' },
		reading: { label: 'Being read', variant: 'secondary' },
		queued: { label: 'Waiting to be read', variant: 'secondary' },
		failed: { label: 'Could not be read', variant: 'destructive' }
	};

	const results = $derived(form?.added?.length ? form.added : data.state === 'used' ? data.earlier : []);
	const asking = $derived(
		data.kind === 'logo'
			? 'Drop your logo files: an SVG if you have one, otherwise a PNG, and every version (on dark, the mark alone).'
			: data.kind
				? `Drop the ${SOURCE_NAMES[data.kind as SourceKind].toLowerCase()} files here.`
				: 'Drop what the brand already has: guideline PDFs, logos in every version, pictures, films and font files.'
	);
</script>

<svelte:head>
	<title>{data.name ? `Send files for ${data.name}` : 'Send brand files'}</title>
	<meta name="robots" content="noindex" />
	{#if href}<link rel="stylesheet" {href} />{/if}
	{#if faces}{@html `<style>${faces}</style>`}{/if}
</svelte:head>

<Theme {look} mode={data.mode} class="min-h-screen">
	<a
		href="#content"
		class="sr-only z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
		>Skip to the content</a
	>
	<main id="content" tabindex="-1" class="mx-auto grid outline-none max-w-2xl grid-cols-1 gap-6 px-4 py-10 sm:py-16">
		<header class="grid gap-2">
			<p class="eyebrow text-muted-foreground">{data.name ?? 'Brand material'}</p>
			<h1 class="heading text-3xl">Send your brand's files</h1>
		</header>

		{#if form?.added?.length}
			<Card.Root>
				<Card.Header>
					<Card.Title class="heading text-xl">Thank you, the files are here</Card.Title>
					<Card.Description>
						Each one is being read now. You can close this page and tell Claude you have sent them.
					</Card.Description>
				</Card.Header>
				<Card.Content>{@render list(results)}</Card.Content>
			</Card.Root>
			{#if form.rejected?.length}{@render rejectedList(form.rejected)}{/if}
		{:else if data.state === 'used'}
			<Card.Root>
				<Card.Header>
					<Card.Title class="heading text-xl">This link has been used</Card.Title>
					<Card.Description>
						It takes one set of files and has done so. To send more, ask Claude for a new link.
					</Card.Description>
				</Card.Header>
				{#if results.length}
					<Card.Content class="grid gap-3">
						<p class="text-sm text-muted-foreground">Sent through it:</p>
						{@render list(results)}
					</Card.Content>
				{/if}
			</Card.Root>
		{:else if data.state === 'expired'}
			<Card.Root>
				<Card.Header>
					<Card.Title class="heading text-xl">This link has expired</Card.Title>
					<Card.Description>Links work for an hour. Ask Claude for a new one and send your files there.</Card.Description>
				</Card.Header>
			</Card.Root>
		{:else}
			<p class="text-muted-foreground">
				{asking} Each file is read as soon as it arrives, so Claude can work with it. Up to {data.maxUpload / 1024 / 1024} MB
				a file. The link works once{#if ready && until}, until {until}{/if}.
			</p>

			<form method="POST" enctype="multipart/form-data" class="grid grid-cols-1 gap-4" use:enhance={submit}>
				<label
					class={[
						'grid cursor-pointer justify-items-center gap-2 rounded-xl border-(length:--border-width) border-dashed px-6 py-10 text-center transition-colors',
						// The input inside is hidden, so the drop zone shows where focus is.
						'focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring',
						over ? 'border-primary bg-accent' : 'border-muted-foreground/40 bg-card hover:bg-accent/60'
					]}
					ondragenter={(event) => {
						event.preventDefault();
						over = true;
					}}
					ondragover={(event) => event.preventDefault()}
					ondragleave={() => (over = false)}
					ondrop={drop}
				>
					<span class="heading text-lg">Drop files here</span>
					<span class="text-sm text-muted-foreground">or click to choose them from your computer</span>
					<input
						bind:this={input}
						class={ready ? 'sr-only' : 'mt-2 text-sm'}
						type="file"
						name="file"
						multiple
						accept=".pdf,.svg,.png,.jpg,.jpeg,.webp,.gif,.avif,.mp4,.mov,.m4v,.webm,.woff,.woff2,.ttf,.otf,.txt,.md,application/pdf,image/*,video/*,font/*,text/plain,text/markdown"
						onchange={() => {
							add(input?.files);
							// Cleared, so choosing again adds to the list instead of replacing it.
							if (input) input.value = '';
						}}
					/>
				</label>

				{#if picked.length}
					<ul class="grid grid-cols-1 gap-2" aria-label="Files to send">
						{#each picked as entry, index (entry.key)}
							{@const note = problem(entry)}
							<li class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border-(length:--border-width) bg-card p-3">
								<div class="min-w-0 flex-1 basis-56">
									<p class="truncate font-medium">{entry.file.name}</p>
									<p class={['text-sm', note ? 'text-destructive' : 'text-muted-foreground']}>
										{note || size(entry.file.size)}
									</p>
								</div>
								<div class="ml-auto flex items-center gap-3">
									{#if entry.kind && PICTURES.includes(entry.kind)}
										<select
											class="h-9 rounded-md border-(length:--border-width) border-input bg-background px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring"
											aria-label="Read {entry.file.name} as"
											bind:value={picked[index].kind}
										>
											{#each PICTURES as kind (kind)}
												<option value={kind}>{kind === 'logo' ? 'A logo' : 'A picture'}</option>
											{/each}
										</select>
									{:else if entry.kind}
										<span class="text-sm text-muted-foreground">{SOURCE_NAMES[entry.kind]}</span>
									{/if}
									<Button variant="ghost" size="sm" onclick={() => picked.splice(index, 1)} aria-label="Remove {entry.file.name}">
										Remove
									</Button>
								</div>
							</li>
						{/each}
					</ul>
				{/if}

				{#if tooMuch && !failure}
					<p class="text-sm text-muted-foreground" role="status">
						Together {size(total)}: more than the {size(data.maxBatch ?? 0)} this link takes at once.
					</p>
				{/if}
				{#if failure || form?.message}
					<p class="text-sm text-destructive" role="alert">{failure || form?.message}</p>
				{/if}
				{#if form?.rejected?.length && !form?.added?.length}{@render rejectedList(form.rejected)}{/if}

				<div class="flex flex-wrap items-center gap-3">
					<Button type="submit" disabled={sending || (ready && !sendable.length)}>
						{sending
							? 'Sending…'
							: ready && sendable.length
								? `Send ${sendable.length} file${sendable.length === 1 ? '' : 's'}`
								: 'Send files'}
					</Button>
					{#if sending}<span class="text-sm text-muted-foreground" aria-live="polite">Large files take a moment.</span>{/if}
				</div>
			</form>
		{/if}
	</main>
</Theme>

{#snippet list(entries: { id: string; name: string; kind: SourceKind; status: string; summary?: string; error?: string }[])}
	<ul class="grid gap-3">
		{#each entries as entry (entry.id)}
			{@const status = STATUS[entry.status] ?? STATUS.queued}
			<li class="grid gap-1">
				<div class="flex flex-wrap items-center gap-2">
					<span class="min-w-0 truncate font-medium">{entry.name}</span>
					<span class="text-sm text-muted-foreground">{SOURCE_NAMES[entry.kind]}</span>
					<Badge variant={status.variant}>{status.label}</Badge>
				</div>
				{#if entry.status === 'read' && entry.summary}
					<p class="text-sm text-muted-foreground">{entry.summary}</p>
				{:else if entry.status === 'failed' && entry.error}
					<p class="text-sm text-muted-foreground">{entry.error}</p>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet rejectedList(entries: { name: string; reason: string }[])}
	<div class="grid gap-1 text-sm" role="status">
		<p class="font-medium">Not added:</p>
		<ul class="grid gap-1 text-muted-foreground">
			{#each entries as entry, index (index)}
				<li>{entry.reason}</li>
			{/each}
		</ul>
	</div>
{/snippet}
