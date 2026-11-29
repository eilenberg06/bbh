<script lang="ts">
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import {
		GLYPHS,
		ROLE_NAMES,
		fileName,
		fontFaceRules,
		onServer,
		googleLink,
		googleSpecimen,
		loadsFrom,
		sourceOf,
		stackOf,
		weightName,
		type Face
	} from './faces.ts';
	import { FAMILY_VAR } from './scale.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';

	/**
	 * One family as a specimen: its name in itself, the roles it plays, every weight in the brand's
	 * words, the alphabet, numerals and signs, where it loads from with what to copy to load it,
	 * and whether it actually loaded here (otherwise the reader is looking at the fallback).
	 */
	let {
		entry,
		sample,
		origin,
		warnings = []
	}: {
		entry: Face;
		sample: string;
		origin: string;
		/** What is wrong with the face's files (a bold cut registered as regular), from the server. */
		warnings?: string[];
	} = $props();

	const face = $derived(entry.face);
	const source = $derived(sourceOf(face));
	// The face is set through the theme's variable, so the page shows exactly what the theme sets.
	const family = $derived(`font-family:${FAMILY_VAR[entry.roles[0]]}`);
	const team = useTeam();
	const rules = $derived(source === 'files' ? fontFaceRules(face, origin, at) : '');

	type Status = 'checking' | 'loaded' | 'fallback' | 'system';
	let status = $state<Status>('checking');

	$effect(() => {
		const name = face.family;
		const system = source === 'system';
		let live = true;
		const look = () => {
			if (!live) return;
			const faces = [...document.fonts].filter((font) => font.family.replace(/^["']|["']$/g, '') === name);
			// A system face is never loaded by the page, and whether the reader has it cannot be told.
			if (system) status = 'system';
			else if (faces.some((font) => font.status === 'loaded')) status = 'loaded';
			else if (faces.some((font) => font.status === 'loading')) status = 'checking';
			else status = 'fallback';
		};
		document.fonts.ready.then(look);
		// A stylesheet that arrives after `ready` adds faces later; look again when they are done.
		document.fonts.addEventListener('loadingdone', look);
		document.fonts.addEventListener('loadingerror', look);
		return () => {
			live = false;
			document.fonts.removeEventListener('loadingdone', look);
			document.fonts.removeEventListener('loadingerror', look);
		};
	});

	const STATUS: Record<Status, string> = {
		checking: 'Loading',
		loaded: 'Loaded',
		fallback: 'Not loaded: showing the fallback',
		system: 'System font'
	};
</script>

<article class="min-w-0 rounded-lg border-(length:--border-width) border-border bg-card text-card-foreground shadow-sm break-inside-avoid">
	<header class="grid grid-cols-1 gap-5 border-b border-border p-5 sm:grid-cols-[auto_1fr] sm:items-end sm:p-6">
		<span
			class="block text-8xl leading-none"
			style="{family};font-weight:{entry.roles[0] === 'heading' ? 'var(--heading-weight)' : 'inherit'}"
			aria-hidden="true">Aa</span
		>
		<div class="min-w-0">
			<div class="flex flex-wrap items-center gap-1.5">
				{#each entry.roles as role (role)}<Badge variant="secondary">{ROLE_NAMES[role]}</Badge>{/each}
				<Badge variant={status === 'fallback' || (warnings.length && status === 'loaded') ? 'destructive' : 'outline'}
					>{warnings.length && status === 'loaded' ? 'Loaded, but not the cut it claims' : STATUS[status]}</Badge
				>
			</div>
			<h3 class="mt-2 text-3xl/tight break-words" style={family}>{face.family}</h3>
			<p class="mt-1 text-sm text-muted-foreground">{loadsFrom(face)}</p>
		</div>
	</header>
	{#if warnings.length}
		<!-- The specimen below shows what readers get, which is not the face as meant: say why first. -->
		<div class="border-b border-border bg-destructive/10 px-5 py-4 text-sm sm:px-6" role="note">
			<p class="font-medium">The specimen below is not how {face.family} should look.</p>
			<ul class="mt-1 grid gap-1 text-muted-foreground">
				{#each warnings as warning, i (i)}<li>{warning}</li>{/each}
			</ul>
		</div>
	{/if}

	<div class="grid grid-cols-1 gap-6 p-5 sm:p-6">
		<div>
			<p class="eyebrow text-muted-foreground">Weights</p>
			<ul class="mt-2 grid gap-1">
				{#each face.weights as weight, i (i)}
					<li class="grid grid-cols-1 gap-x-4 gap-y-0.5 border-t border-border py-2 first:border-t-0 sm:grid-cols-[8rem_1fr] sm:items-baseline">
						<span class="font-mono text-xs text-muted-foreground">{weight} {weightName(weight)}</span>
						<span class="min-w-0 truncate text-2xl" style="{family};font-weight:{weight}">{sample}</span>
					</li>
				{/each}
			</ul>
		</div>

		<div class="grid grid-cols-1 gap-2 text-2xl/snug wrap-anywhere" style={family}>
			<p class="eyebrow text-muted-foreground">Characters</p>
			<p class="tracking-wide">{GLYPHS.upper}</p>
			<p class="tracking-wide">{GLYPHS.lower}</p>
			<p class="tracking-wide">{GLYPHS.numerals}</p>
			<p class="text-xl text-muted-foreground">{GLYPHS.punctuation}</p>
			<p class="text-xl text-muted-foreground">{GLYPHS.accents}</p>
		</div>

		<dl class="grid gap-4 border-t border-border pt-5 text-sm sm:grid-cols-2">
			<div class="min-w-0">
				<dt class="eyebrow text-muted-foreground">In the theme</dt>
				<dd class="mt-1.5 flex flex-wrap items-center gap-2">
					<code class="font-mono text-xs break-all">{entry.vars.map((name) => `var(${name})`).join(', ')}</code>
					<CopyButton text={`font-family: var(${entry.vars[0]});`} label="Copy CSS" />
				</dd>
			</div>
			<div class="min-w-0">
				<dt class="eyebrow text-muted-foreground">Stack with fallback</dt>
				<dd class="mt-1.5 flex flex-wrap items-center gap-2">
					<code class="font-mono text-xs break-all">{stackOf(face)}</code>
					<CopyButton text={stackOf(face)} label="Copy stack" />
				</dd>
			</div>
		</dl>

		{#if source === 'google'}
			<div class="flex flex-wrap items-center gap-2 text-sm">
				<a class="font-medium underline underline-offset-4 transition-colors hover:text-primary" href={googleSpecimen(face)} target="_blank" rel="noreferrer"
					>{face.family} on Google Fonts</a
				>
				<CopyButton text={googleLink(face)} label="Copy <link> tags" />
			</div>
		{:else if source === 'files'}
			<div class="grid gap-2 text-sm">
				<p class="eyebrow text-muted-foreground">Files</p>
				{#if face.files?.length}
					<ul class="grid gap-1">
						{#each face.files as file, index (index)}
							<li class="flex flex-wrap items-center justify-between gap-2 border-t border-border py-1.5 first:border-t-0">
								<span class="min-w-0 break-all">{fileName(file.url)}</span>
								<span class="flex items-center gap-3">
									<span class="font-mono text-xs text-muted-foreground">{file.weight} {file.style}</span>
									<a class="no-print font-medium underline underline-offset-4 transition-colors hover:text-primary" href={onServer(file.url, at)} download={fileName(file.url)}
										>Download</a
									>
								</span>
							</li>
						{/each}
					</ul>
					<div><CopyButton text={rules} label="Copy @font-face" /></div>
				{:else}
					<p class="text-muted-foreground">No files are on record for this face, so readers see the fallback.{team() ? ' Add them as a source in the studio.' : ''}</p>
				{/if}
				<p class="text-muted-foreground">Check the licence before the files go onto other sites or apps.</p>
			</div>
		{/if}
	</div>
</article>
