<script lang="ts">
	import AtSign from '@lucide/svelte/icons/at-sign';
	import MessageSquareText from '@lucide/svelte/icons/message-square-text';
	import Plus from '@lucide/svelte/icons/plus';
	import Shapes from '@lucide/svelte/icons/shapes';
	import Upload from '@lucide/svelte/icons/upload';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { fileSize, looksLikeAddress, splitAddresses } from './describe.ts';

	/**
	 * The ways to bring a brand's material: its website (with a guideline site), files dropped or
	 * chosen, a pasted text, social profiles. Each thing added becomes a source and starts being
	 * read at once; the list beside it shows how that goes. Used on `/start` and in the studio.
	 */
	let { studio, idPrefix = 'add' }: { studio: Studio; idPrefix?: string } = $props();

	/** The largest upload the server takes (`MAX_UPLOAD` in `intake/sources.ts`), checked here so a huge file is not sent for nothing. */
	const MAX_UPLOAD = 40 * 1024 * 1024;
	const ACCEPT = '.pdf,.svg,.png,.jpg,.jpeg,.webp,.gif,.avif,.mp4,.mov,.m4v,.webm,.woff,.woff2,.ttf,.otf,.txt,.md';

	type Part = 'website' | 'files' | 'text' | 'social';

	let website = $state('');
	let guideline = $state('');
	let withGuideline = $state(false);
	let text = $state('');
	let textName = $state('');
	let profiles = $state('');
	let open = $state<'text' | 'social' | null>(null);
	let dragging = $state(false);
	let problem = $state<{ part: Part; text: string } | null>(null);
	let added = $state('');

	let filesInput = $state<HTMLInputElement | null>(null);
	let logoInput = $state<HTMLInputElement | null>(null);

	const busy = $derived(studio.isBusy('sources'));

	/** Runs one way of adding and says how it went, next to the part that was used. */
	async function attempt(part: Part, work: () => Promise<number>): Promise<boolean> {
		problem = null;
		added = '';
		const count = await work();
		if (studio.error) {
			problem = { part, text: studio.error };
			return false;
		}
		added = count === 1 ? 'Added. Reading has started.' : `Added ${count}. Reading has started.`;
		return true;
	}

	async function addWebsite(event: SubmitEvent) {
		event.preventDefault();
		if (!looksLikeAddress(website)) return void (problem = { part: 'website', text: 'That does not look like a web address. Try something like yourcompany.com.' });
		if (withGuideline && guideline.trim() && !looksLikeAddress(guideline))
			return void (problem = { part: 'website', text: 'The guideline address does not look like a web address.' });
		const ok = await attempt('website', async () =>
			(await studio.addSource({ kind: 'website', url: website.trim(), guidelineUrl: withGuideline ? guideline.trim() || undefined : undefined })).length
		);
		if (ok) {
			website = '';
			guideline = '';
			withGuideline = false;
		}
	}

	async function addFiles(list: FileList | File[] | null | undefined, kind?: string) {
		const files = [...(list ?? [])];
		if (!files.length) return;
		const tooBig = files.filter((file) => file.size > MAX_UPLOAD);
		const fit = files.filter((file) => file.size <= MAX_UPLOAD);
		if (fit.length) await attempt('files', async () => (await studio.upload(fit, kind)).length);
		if (tooBig.length)
			problem = {
				part: 'files',
				text: [
					problem?.part === 'files' ? problem.text : '',
					...tooBig.map((file) => `${file.name} is ${fileSize(file.size)}; the limit is 40 MB.`)
				]
					.filter(Boolean)
					.join(' ')
			};
		if (filesInput) filesInput.value = '';
		if (logoInput) logoInput.value = '';
	}

	async function addText(event: SubmitEvent) {
		event.preventDefault();
		if (!text.trim()) return void (problem = { part: 'text', text: 'Paste the text first.' });
		const ok = await attempt('text', async () => (await studio.addSource({ kind: 'text', text, name: textName.trim() || undefined })).length);
		if (ok) {
			text = '';
			textName = '';
			open = null;
		}
	}

	async function addProfiles(event: SubmitEvent) {
		event.preventDefault();
		const addresses = splitAddresses(profiles);
		const wrong = addresses.filter((address) => !looksLikeAddress(address));
		if (!addresses.length) return void (problem = { part: 'social', text: 'Paste the address of a profile first.' });
		if (wrong.length) return void (problem = { part: 'social', text: `Not a web address: ${wrong.join(', ')}.` });
		const ok = await attempt('social', async () => {
			let count = 0;
			for (const url of addresses) {
				count += (await studio.addSource({ kind: 'social', url })).length;
				if (studio.error) break;
			}
			return count;
		});
		if (ok) {
			profiles = '';
			open = null;
		}
	}

	const toggle = (part: 'text' | 'social') => {
		open = open === part ? null : part;
		problem = null;
	};
</script>

{#snippet trouble(part: Part)}
	{#if problem?.part === part}
		<p class="text-sm text-destructive" role="alert">{problem.text}</p>
	{/if}
{/snippet}

<div class="grid min-w-0 grid-cols-1 gap-5">
	<form class="grid gap-2" onsubmit={addWebsite}>
		<Label for="{idPrefix}-website">Website</Label>
		<div class="flex gap-2">
			<Input
				id="{idPrefix}-website"
				bind:value={website}
				inputmode="url"
				autocomplete="url"
				spellcheck="false"
				placeholder="yourcompany.com"
				aria-invalid={problem?.part === 'website' || undefined}
			/>
			<Button type="submit" disabled={busy || !website.trim()}>Add</Button>
		</div>
		{#if withGuideline}
			<div class="grid gap-2">
				<Label for="{idPrefix}-guideline" class="text-muted-foreground">Brand guideline site</Label>
				<div class="flex gap-2">
					<Input
						id="{idPrefix}-guideline"
						bind:value={guideline}
						inputmode="url"
						spellcheck="false"
						placeholder="brand.yourcompany.com"
					/>
					<Button
						variant="ghost"
						size="icon"
						aria-label="No guideline site"
						onclick={() => {
							withGuideline = false;
							guideline = '';
						}}><X /></Button
					>
				</div>
			</div>
		{:else}
			<button
				type="button"
				class="inline-flex w-fit items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground"
				onclick={() => (withGuideline = true)}
			>
				<Plus class="size-3.5" aria-hidden="true" />The brand has a guideline site too
			</button>
		{/if}
		{@render trouble('website')}
	</form>

	<div class="grid gap-2">
		<p class="text-sm font-medium" id="{idPrefix}-files-label">Files</p>
		<div
			role="group"
			aria-labelledby="{idPrefix}-files-label"
			class={[
				'grid place-items-center gap-2 rounded-lg border-(length:--border-width) border-dashed px-4 py-6 text-center transition-[color,box-shadow] focus-within:ring-[3px] focus-within:ring-ring',
				dragging ? 'border-ring bg-accent' : 'border-border bg-background'
			]}
			ondragenter={(event) => {
				event.preventDefault();
				dragging = true;
			}}
			ondragover={(event) => {
				event.preventDefault();
				if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
				dragging = true;
			}}
			ondragleave={(event) => {
				if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) dragging = false;
			}}
			ondrop={(event) => {
				event.preventDefault();
				dragging = false;
				void addFiles(event.dataTransfer?.files);
			}}
		>
			<span class="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
				<Upload class="size-4" aria-hidden="true" />
			</span>
			<p class="text-sm">
				Drop files here, or
				<button
					type="button"
					class="rounded-sm font-medium underline underline-offset-4 transition-colors hover:text-muted-foreground"
					disabled={busy}
					onclick={() => filesInput?.click()}>choose them</button
				>
			</p>
			<p class="max-w-sm text-xs text-muted-foreground">
				Guideline PDFs and decks, the logo as SVG, photos, films, font files, texts. Up to 40 MB each.
			</p>
			<input
				bind:this={filesInput}
				type="file"
				multiple
				accept={ACCEPT}
				class="sr-only"
				tabindex="-1"
				aria-hidden="true"
				onchange={(event) => addFiles((event.currentTarget as HTMLInputElement).files)}
			/>
			<input
				bind:this={logoInput}
				type="file"
				accept=".svg,.png,.jpg,.jpeg,.webp"
				class="sr-only"
				tabindex="-1"
				aria-hidden="true"
				onchange={(event) => addFiles((event.currentTarget as HTMLInputElement).files, 'logo')}
			/>
		</div>
		<button
			type="button"
			class="inline-flex w-fit items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground"
			disabled={busy}
			onclick={() => logoInput?.click()}
		>
			<Shapes class="size-3.5" aria-hidden="true" />The logo is only a PNG or JPEG? Upload it as the logo
		</button>
		<!-- Always in the page, so a screen reader hears the words when they change. -->
		<p class="text-xs text-muted-foreground empty:hidden" role="status">{busy && !problem ? 'Uploading…' : ''}</p>
		{@render trouble('files')}
	</div>

	<div class="grid gap-3">
		<div class="flex flex-wrap gap-2">
			<Button variant={open === 'text' ? 'secondary' : 'outline'} size="sm" aria-expanded={open === 'text'} onclick={() => toggle('text')}>
				<MessageSquareText />Paste a text
			</Button>
			<Button variant={open === 'social' ? 'secondary' : 'outline'} size="sm" aria-expanded={open === 'social'} onclick={() => toggle('social')}>
				<AtSign />Add social profiles
			</Button>
		</div>

		{#if open === 'text'}
			<form class="grid gap-2 rounded-lg bg-muted/50 p-3" onsubmit={addText}>
				<Label for="{idPrefix}-text">A text about the brand</Label>
				<textarea
					id="{idPrefix}-text"
					bind:value={text}
					rows="5"
					class="w-full min-w-0 rounded-md border-(length:--border-width) border-input bg-background px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring md:text-sm dark:bg-input/30"
					placeholder="An about page, a leaflet, a pitch, notes on tone or colours. Anything in words."
				></textarea>
				<div class="flex flex-wrap gap-2">
					<Input bind:value={textName} class="min-w-40 flex-1" placeholder="What it is (optional), e.g. About us" aria-label="What the text is" />
					<Button type="submit" disabled={busy || !text.trim()}>Add the text</Button>
				</div>
				{@render trouble('text')}
			</form>
		{:else if open === 'social'}
			<form class="grid gap-2 rounded-lg bg-muted/50 p-3" onsubmit={addProfiles}>
				<Label for="{idPrefix}-social">Profile addresses</Label>
				<textarea
					id="{idPrefix}-social"
					bind:value={profiles}
					rows="3"
					spellcheck="false"
					class="w-full min-w-0 rounded-md border-(length:--border-width) border-input bg-background px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring md:text-sm dark:bg-input/30"
					placeholder="instagram.com/yourcompany&#10;linkedin.com/company/yourcompany"
				></textarea>
				<p class="text-xs text-muted-foreground">One per line. Instagram, LinkedIn, X, TikTok, YouTube, Facebook, or any public page.</p>
				<div><Button type="submit" disabled={busy || !profiles.trim()}>Add the profiles</Button></div>
				{@render trouble('social')}
			</form>
		{/if}
	</div>

	{#if added && !problem}<p class="text-sm text-muted-foreground" role="status">{added}</p>{/if}
</div>
