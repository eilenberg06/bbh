<script lang="ts">
	import ImageUp from '@lucide/svelte/icons/image-up';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import StatusBadge from '#lib/components/studio/sources/StatusBadge.svelte';
	import { adoptionLines, filePreview } from '#lib/components/studio/sources/describe.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';

	/**
	 * "We have a logo": the brand's own logo file is uploaded as a source of kind `logo`, read like
	 * every source, and adopted (`adopt_brand`), which puts it on the board and makes it the brand's
	 * logo. Adopting reads every step that is still open, so the card says that before it is pressed.
	 */
	let { studio }: { studio: Studio } = $props();

	/** The largest upload the server takes (`MAX_UPLOAD` in `intake/sources.ts`). */
	const MAX_UPLOAD = 40 * 1024 * 1024;
	const ACCEPT = '.svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp';

	let input = $state<HTMLInputElement | null>(null);
	let dragging = $state(false);
	let problem = $state<string | null>(null);
	let result = $state<{ logo?: string; others: string[] } | null>(null);

	const sources = $derived(studio.state.sources.filter((source) => source.kind === 'logo'));
	const read = $derived(sources.filter((source) => source.status === 'read'));
	const waiting = $derived(sources.some((source) => source.status === 'queued' || source.status === 'reading'));
	const uploading = $derived(studio.isBusy('sources'));
	const adopting = $derived(studio.isBusy('adopt_brand'));
	const hasLogo = $derived(studio.state.draft?.chosen.logo !== undefined);
	/** What `adopt_brand` says about an area when it took nothing from the material for it. */
	const NOTHING_TAKEN = /says nothing|could not be read|nothing new|not adopted|skipped/i;

	async function add(list: FileList | File[] | null | undefined) {
		problem = null;
		const files = [...(list ?? [])];
		if (!files.length) return;
		const fit = files.filter((file) => file.size <= MAX_UPLOAD);
		if (fit.length < files.length) problem = 'A file is larger than 40 MB and was left out.';
		if (!fit.length) return;
		await studio.upload(fit, 'logo');
		if (studio.error) problem = studio.error;
		if (input) input.value = '';
	}

	async function adopt() {
		result = null;
		// A logo on record is only read again when asked; pressing this is asking.
		const reply = await studio.act('adopt_brand', hasLogo ? { redo: ['logo'] } : {});
		if (!reply) return;
		const { lines } = adoptionLines(reply.text);
		const logo = lines.find((line) => line.area === 'logo')?.text;
		const others = lines.filter((line) => line.area && line.area !== 'logo' && !/^already decided|^decided in the meantime|^the material says nothing|^could not be read|^nothing new/.test(line.text));
		result = { logo, others: others.map((line) => `${line.area}: ${line.text}`) };
	}

	function onDrop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		void add(event.dataTransfer?.files);
	}
</script>

<section class="grid min-w-0 gap-4" aria-labelledby="own-logo-heading">
	<div class="grid gap-1">
		<h3 id="own-logo-heading" class="eyebrow text-muted-foreground">We have a logo</h3>
		<p class="text-sm text-muted-foreground">
			Upload the logo the brand already uses. An SVG is best: it is checked, cleaned and used for every version. A PNG or
			JPEG is read too, but a vector is still needed before it can become the brand’s logo.
		</p>
	</div>

	<div
		class={[
			'grid min-w-0 justify-items-center gap-2 rounded-lg border-(length:--border-width) border-dashed p-5 text-center transition-[color,box-shadow] focus-within:ring-[3px] focus-within:ring-ring',
			dragging ? 'border-primary bg-primary/5' : 'border-border'
		]}
		role="group"
		aria-label="Drop a logo file here"
		ondragover={(event) => {
			event.preventDefault();
			dragging = true;
		}}
		ondragleave={() => (dragging = false)}
		ondrop={onDrop}
	>
		<ImageUp class="size-6 text-muted-foreground" aria-hidden="true" />
		<p class="text-sm">Drop the logo file here, or</p>
		<input
			bind:this={input}
			id="logo-file"
			type="file"
			accept={ACCEPT}
			multiple
			class="sr-only"
			onchange={(event) => add(event.currentTarget.files)}
		/>
		<Button variant="outline" size="sm" disabled={uploading} onclick={() => input?.click()}>
			{#if uploading}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Uploading…{:else}Choose a file{/if}
		</Button>
		{#if problem}<p class="text-xs text-destructive" role="alert">{problem}</p>{/if}
	</div>

	{#if sources.length}
		<ul class="grid gap-2">
			{#each sources as source (source.id)}
				{@const preview = filePreview(source)}
				<li class="flex min-w-0 flex-wrap items-start gap-3 rounded-lg border-(length:--border-width) border-border bg-card p-3 text-card-foreground">
					{#if preview}
						<span class="grid size-16 shrink-0 place-items-center rounded-md border-(length:--border-width) border-border bg-background p-1.5">
							<img src={at(preview)} alt="{source.name}, as uploaded" class="max-h-full max-w-full object-contain" />
						</span>
					{/if}
					<div class="grid min-w-0 flex-1 gap-1">
						<div class="flex min-w-0 flex-wrap items-center gap-2">
							<p class="min-w-0 truncate text-sm font-medium" title={source.name}>{source.name}</p>
							<StatusBadge status={source.status} />
						</div>
						{#if source.status === 'failed'}
							<p class="text-xs text-destructive">{source.error || 'It could not be read.'}</p>
						{:else if source.extract}
							<p class="text-xs text-muted-foreground">{source.extract.summary}</p>
							{#each source.extract.notes ?? [] as note, i (i)}
								<p class="text-xs text-muted-foreground">{note}</p>
							{/each}
						{/if}
					</div>
					{#if source.status === 'failed' || source.status === 'read'}
						<Button
							variant="ghost"
							size="icon-sm"
							disabled={uploading}
							title="Read again"
							aria-label="Read {source.name} again"
							onclick={() => studio.rereadSource(source.id)}><RefreshCw /></Button
						>
					{/if}
				</li>
			{/each}
		</ul>

		<div class="grid gap-2">
			<div class="flex flex-wrap items-center gap-3">
				<Button onclick={adopt} disabled={!read.length || adopting} class="max-sm:w-full">
					{#if adopting}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Adopting…{:else}Adopt this logo{/if}
				</Button>
				<p class="min-w-0 flex-1 text-xs text-muted-foreground">
					{#if !read.length}
						{waiting ? 'It can be adopted once it is read.' : 'Nothing is read yet: read the file again or upload another.'}
					{:else}
						{hasLogo ? 'Replaces the logo on record with the one read from the material.' : 'Makes it the brand’s logo.'}
						Steps that are still open are filled from the material at the same time.
					{/if}
				</p>
			</div>
			{#if result}
				{@const taken = Boolean(result.logo) && !NOTHING_TAKEN.test(result.logo ?? '')}
				<div
					class={['grid gap-1 rounded-md px-3 py-2 text-sm', taken ? 'bg-muted' : 'border-(length:--border-width) border-destructive/40 bg-destructive/5']}
					role={taken ? 'status' : 'alert'}
				>
					{#if taken}
						<p><span class="font-medium">Logo:</span> {result.logo}</p>
					{:else}
						<!-- Pressing the button and seeing nothing change must never be the end of it: say so, and what to do. -->
						<p class="font-medium">Nothing changed: no logo was adopted.</p>
						<p class="text-xs text-muted-foreground">
							{result.logo ? `Adopting said: ${result.logo}.` : 'Adopting said nothing about the logo.'}
							{read.some((source) => source.extract?.logos?.some((logo) => logo.format === 'svg'))
								? ' Try reading the file again; if it stays like this, draw one from an idea below or ask the assistant.'
								: ' Upload the logo as an SVG if the brand has one; otherwise draw one from an idea below or ask the assistant. The Review panel says what still holds the Logo gate.'}
						</p>
					{/if}
					{#if result.others.length}
						<p class="text-xs text-muted-foreground">Also taken from the material: {result.others.join('; ')}</p>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
</section>
