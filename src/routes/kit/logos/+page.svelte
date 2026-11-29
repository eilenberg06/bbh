<script lang="ts">
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import ClearSpace from '#lib/components/kit/logos/ClearSpace.svelte';
	import Ground from '#lib/components/kit/logos/Ground.svelte';
	import MinimumSize from '#lib/components/kit/logos/MinimumSize.svelte';
	import Misuse from '#lib/components/kit/logos/Misuse.svelte';
	import VersionCard from '#lib/components/kit/logos/VersionCard.svelte';
	import { READS_WELL, clearSpace, minimum, type Ground as GroundName } from '#lib/components/kit/logos/geometry.ts';
	import { ANIMATED, PACK, availableFile, headTags, versionsOf } from '#lib/components/kit/logos/versions.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { lookOf } from '#lib/theme.ts';
	import { at } from '#lib/at.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Logos page: the logo on the brand's grounds, the idea behind it, every version of the
	 * logo pack with its download, clear space and smallest size drawn on the real logo, what not to
	 * do, and the animated logo once one is approved. Built from the exports the server lists, so a
	 * version appears as soon as its file can be had. Logos are only ever images or backgrounds.
	 */
	let { data }: PageProps = $props();

	const draft = $derived(data.draft!);
	const look = $derived(lookOf(draft));
	const name = $derived(draft.name);
	const copy = $derived(copyOf(draft));
	const versions = $derived(versionsOf(data.exports));
	const pack = $derived(availableFile(data.exports, PACK));
	const svgFile = $derived(availableFile(data.exports, 'logo.svg'));
	const pngFile = $derived(availableFile(data.exports, 'logo.png'));
	const animated = $derived(availableFile(data.exports, ANIMATED));
	const tags = $derived(headTags(data.exports, (path) => `${data.origin}${at(path)}`));
	const team = useTeam();
	const measure = $derived(data.measure);
	const logoMissing = $derived(data.exports.find((entry) => entry.file === 'logo.svg')?.unavailable);

	const GROUND_NAMES: Record<GroundName, string> = { light: 'Light background', dark: 'Dark background', brand: 'Brand colour' };

	/**
	 * For each ground: the version the server found to read there, and what to say about it. A
	 * one-colour version standing in is a rule worth stating; a ground nothing reads on is said
	 * plainly, and the logo is shown on the ground where it does read instead of on an empty tile.
	 */
	const grounds = $derived(
		(['light', 'dark', 'brand'] as const).map((ground) => {
			const placement = data.placements?.[ground];
			const file = placement?.file ?? 'logo.svg';
			const entry = file === 'logo.svg' ? undefined : availableFile(data.exports, file);
			const named = GROUND_NAMES[ground].toLowerCase();
			return {
				ground,
				on: placement?.on ?? ground,
				src: entry ? at(entry.href) : data.logo!,
				file,
				note: placement?.lost
					? `No version of the logo reads on the ${named}. Shown here on the ${GROUND_NAMES[placement.on].toLowerCase()}, where it does: keep it off the ${named}.`
					: undefined,
				rule: /mono/.test(file)
					? `The full-colour logo gets lost here, so this ground takes the ${file.includes('white') ? 'white' : 'black'} version.`
					: undefined
			};
		})
	);

	// The ground the logo's own drawings (idea, clear space, sizes, misuse) are shown on: light,
	// unless the logo gets lost there and reads better on dark (a pale or nearly white logo).
	// A dark-first brand (Linear) shows them on dark, as long as the logo reads there.
	const stage = $derived.by<'light' | 'dark'>(() => {
		const own = draft.chosen.colors?.ownMode ?? 'light';
		if (!measure) return own;
		if (own === 'dark') return measure.reads.dark >= READS_WELL || measure.reads.dark >= measure.reads.light ? 'dark' : 'light';
		return measure.reads.light < READS_WELL && measure.reads.dark > measure.reads.light ? 'dark' : 'light';
	});
	// The master SVG is shown on that ground too, else a pale logo's own card looks empty. Not the PNG:
	// `logo.png` is always the version made for light grounds (a pale logo is inked for it), so on a
	// dark card it would be the one that looks empty.
	const shown = $derived(versions.map((version) => (stage === 'dark' && version.file === 'logo.svg' ? { ...version, ground: 'dark' as const } : version)));

	// The animated logo restarts when its image is loaded again.
	let replay = $state(0);
	const ratio = $derived(measure ? `${measure.width} / ${measure.height}` : undefined);
	const smallest = $derived(minimum(measure?.box ?? { x: 0, y: 0, width: 1, height: 1 }));
</script>

<svelte:head>
	<title>Logo · {data.draft?.name ?? 'Brand'} brand</title>
</svelte:head>

{#if !data.draft}
	<PageHeader eyebrow="Brand" title="Logo" lead="The logo in every version, with its clear space, sizes and downloads." />
	<Missing title="No brand has been started yet." view="start" tool="start_brand">This page fills in as the brand is decided.</Missing>
{:else}
{#snippet downloads()}
	{#if pack}
		<Button href={at(pack.href)} download={pack.file}>Download the logo pack</Button>
	{/if}
	{#if svgFile}
		<Button href={at(svgFile.href)} download="logo.svg" variant={pack ? 'outline' : 'default'}>SVG</Button>
	{/if}
	{#if pngFile}
		<Button href={at(pngFile.href)} download="logo.png" variant="outline">PNG</Button>
	{/if}
{/snippet}

<PageHeader
	eyebrow="Brand"
	title="Logo"
	lead={data.logo
		? `The ${name} logo in every version, with the space it needs, the smallest size it holds up at, and what not to do with it.`
		: `The ${name} logo will be shown here in every version, with its clear space, sizes and downloads.`}
	actions={data.logo ? downloads : undefined}
/>

{#if !data.logo}
	<div class="rounded-lg border border-dashed border-border bg-card p-8 text-card-foreground">
		<h2 class="heading text-2xl">{draft.chosen.logo === undefined ? 'No logo yet' : 'The logo is missing'}</h2>
		<p class="mt-2 max-w-xl text-muted-foreground">
			{#if draft.chosen.logo === undefined}
				Draw one in the studio from three ideas, or upload the logo {name} already has. Once it is chosen, this page shows it on
				every ground, with its versions and downloads.
			{:else}
				Logo {draft.chosen.logo} is chosen, but its drawing is no longer stored{logoMissing ? `: ${logoMissing}` : ''}. Draw or upload a
				logo in the studio and choose it again.
			{/if}
		</p>
		{#if team()}<Button href={at('/studio?view=logo')} class="no-print mt-5">Open the studio</Button>{/if}
	</div>
{:else}
	<!-- Every repeat below takes the logo from this one variable, as a background. -->
	<div style:--logo={`url("${data.logo}")`}>
		<Section id="grounds" title="On light, dark and the brand colour" note="The logo on the three grounds it meets most, in the brand’s own colours.">
			<div class="grid gap-4 md:grid-cols-3">
				{#each grounds as ground (ground.ground)}
					<figure class="grid break-inside-avoid content-start gap-2">
						<Ground {look} ground={ground.on} class="aspect-[4/3] rounded-lg border border-border p-8 shadow-sm">
							<img src={ground.src} alt="{name} logo on the {GROUND_NAMES[ground.ground].toLowerCase()}" class="h-full w-full object-contain" />
						</Ground>
						<figcaption class="grid gap-1 text-sm">
							<span class="flex flex-wrap items-baseline justify-between gap-x-3">
								<span class="font-medium">{GROUND_NAMES[ground.ground]}</span>
								<span class="font-mono text-xs text-muted-foreground">{ground.file}</span>
							</span>
							{#if ground.note}<span class="text-destructive">{ground.note}</span>{/if}
							{#if ground.rule}<span class="text-muted-foreground">{ground.rule}</span>{/if}
						</figcaption>
					</figure>
				{/each}
			</div>
		</Section>

		{#if data.story}
			{@const story = data.story}
			<Section id="idea" title="The idea behind it">
				<div class="grid gap-6 rounded-lg border border-border bg-card p-6 text-card-foreground shadow-sm sm:p-8 md:grid-cols-[2fr_3fr] md:items-center">
					<Ground {look} ground={stage} class="aspect-square max-h-64 rounded-md p-6 md:max-h-none">
						<img src={data.logo} alt="{name} logo" class="h-full w-full object-contain" />
					</Ground>
					<div class="grid content-start gap-4">
						{#if story.origin}
							<p class="eyebrow text-muted-foreground">Taken from the brand’s own material</p>
							<p class="heading text-3xl/tight">The logo {name} already uses.</p>
							{#if story.origin.note}<p class="text-muted-foreground">{story.origin.note}</p>{/if}
						{:else}
							<p class="eyebrow text-muted-foreground">{story.stylised ? 'A designed mark' : 'A drawing'}</p>
							<p class="heading text-3xl/tight">{story.pitch ?? copy.headline}</p>
							<p class="text-muted-foreground">
								{#if story.stylised}
									A flat geometric mark of {story.subject}, designed in the brand’s colours with few shapes, so it reads at
									the size of a browser tab.
								{:else}
									A drawing of {story.subject}: one real thing everyone recognises, set beside the name {name}.
								{/if}
							</p>
						{/if}
						{#if story.motion}
							<p class="text-sm text-muted-foreground"><span class="font-medium text-foreground">In motion:</span> {story.motion}</p>
						{/if}
					</div>
				</div>
			</Section>
		{/if}

		<Section
			id="versions"
			title="Every version"
			note={pack
				? 'Each version for the place it is made for. The logo pack holds all of them in one file.'
				: 'Each version for the place it is made for. More versions appear here as the logo pack is made.'}
		>
			{#if versions.length}
				<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{#each shown as version (version.file)}
						<VersionCard {version} {look} origin={data.origin} {name} />
					{/each}
				</div>
			{:else}
				<p class="text-muted-foreground">No version of the logo can be downloaded yet{logoMissing ? `: ${logoMissing}` : '.'}</p>
			{/if}
		</Section>

		{#if tags}
			<Section id="website" title="On a website" note="Copy the icons to the root of the site and put these lines in its head.">
				{#snippet actions()}<CopyButton text={tags} label="Copy the tags" />{/snippet}
				<pre class="overflow-x-auto rounded-lg border border-border bg-muted p-4 font-mono text-xs/6 text-muted-foreground"><code>{tags}</code></pre>
			</Section>
		{/if}

		<Section
			id="clear-space"
			title="Clear space"
			note={measure
				? `Keep a band of x free on every side: x is a quarter of the logo’s ${measure.box.width >= measure.box.height ? 'height' : 'width'}, measured from the drawing itself (${Math.round(clearSpace(measure.box).x)} units of the file). Nothing enters it: no text, no edge, no other logo.`
				: 'Keep a band of x free on every side: x is a quarter of the logo’s shorter side. Nothing enters it: no text, no edge, no other logo.'}
		>
			<ClearSpace {measure} {look} {name} ground={stage} />
		</Section>

		<Section
			id="minimum-size"
			title="Smallest size"
			note={`Never smaller than ${smallest.screen} pixels ${smallest.side === 'height' ? 'high' : 'wide'} on screen. These are real pixels.`}
		>
			<MinimumSize {measure} {look} {name} ground={stage} />
		</Section>

		<Section id="misuse" title="What not to do" note="The logo is only ever used as it is in the files above.">
			<Misuse {measure} {look} {name} headline={copy.headline} ground={stage} />
		</Section>

		{#if animated}
			<Section id="animated" title="In motion" note={data.story?.motion ?? 'The approved animation of the logo.'}>
				{#snippet actions()}
					<Button variant="outline" size="sm" onclick={() => replay++}>Play again</Button>
					<Button href={at(animated.href)} download={ANIMATED} variant="outline" size="sm">Download</Button>
				{/snippet}
				<Ground {look} ground="light" class="rounded-lg border border-border p-8 shadow-sm sm:p-12">
					{#key replay}
						<img
							src="{at(animated.href)}{replay ? `?replay=${replay}` : ''}"
							alt="{name} logo, animated"
							class="h-auto max-h-80 w-full object-contain"
							style:aspect-ratio={ratio}
						/>
					{/key}
				</Ground>
				<p class="mt-3 text-sm text-muted-foreground">
					An SVG with its animation inside: it plays wherever an SVG is shown as a picture, and needs no script. Use it where the
					logo greets someone, once; everywhere else, the still logo.
				</p>
			</Section>
		{/if}
	</div>
{/if}
{/if}
