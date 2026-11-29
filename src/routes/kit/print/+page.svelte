<script lang="ts">
	import { formatHex } from 'culori';
	import { at } from '#lib/at.ts';
	import { STRATEGY_FIELDS } from '#lib/brand.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import Section from '#lib/components/kit/Section.svelte';
	import BrandColours from '#lib/components/kit/colors/BrandColours.svelte';
	import ChartColours from '#lib/components/kit/colors/ChartColours.svelte';
	import ContrastTable from '#lib/components/kit/colors/ContrastTable.svelte';
	import PaletteOrigin from '#lib/components/kit/colors/PaletteOrigin.svelte';
	import Proportions from '#lib/components/kit/colors/Proportions.svelte';
	import RoleTable from '#lib/components/kit/colors/RoleTable.svelte';
	import ClearSpace from '#lib/components/kit/logos/ClearSpace.svelte';
	import Ground from '#lib/components/kit/logos/Ground.svelte';
	import MinimumSize from '#lib/components/kit/logos/MinimumSize.svelte';
	import Misuse from '#lib/components/kit/logos/Misuse.svelte';
	import VersionCard from '#lib/components/kit/logos/VersionCard.svelte';
	import { READS_WELL, clearSpace, minimum, type Ground as GroundName } from '#lib/components/kit/logos/geometry.ts';
	import { ANIMATED, availableFile, forGround, versionsOf } from '#lib/components/kit/logos/versions.ts';
	import BriefCard from '#lib/components/kit/media/BriefCard.svelte';
	import CodeBlock from '#lib/components/kit/media/CodeBlock.svelte';
	import ImageryStyle from '#lib/components/kit/media/ImageryStyle.svelte';
	import MotionCurve from '#lib/components/kit/media/MotionCurve.svelte';
	import MotionSnippets from '#lib/components/kit/media/MotionSnippets.svelte';
	import Origin from '#lib/components/kit/media/Origin.svelte';
	import PromptCard from '#lib/components/kit/media/PromptCard.svelte';
	import { mediaOf, sizeOf } from '#lib/components/kit/media/media.ts';
	import { ENTRANCE_NOTE, REDUCED_CSS } from '#lib/components/kit/media/motion.ts';
	import { longDate } from '#lib/components/kit/shell/nav.ts';
	import { heroWords } from '#lib/components/kit/shell/previews.ts';
	import CodeSpecimen from '#lib/components/kit/typography/CodeSpecimen.svelte';
	import FaceSpecimen from '#lib/components/kit/typography/FaceSpecimen.svelte';
	import ScaleTable from '#lib/components/kit/typography/ScaleTable.svelte';
	import SetTogether from '#lib/components/kit/typography/SetTogether.svelte';
	import TypeRules from '#lib/components/kit/typography/TypeRules.svelte';
	import { facesOf } from '#lib/components/kit/typography/faces.ts';
	import { typeRules } from '#lib/components/kit/typography/rules.ts';
	import { typeScale } from '#lib/components/kit/typography/scale.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Brief from '#lib/components/kit/words/Brief.svelte';
	import Competitors from '#lib/components/kit/words/Competitors.svelte';
	import Entry from '#lib/components/kit/words/Entry.svelte';
	import Rules from '#lib/components/kit/words/Rules.svelte';
	import Samples from '#lib/components/kit/words/Samples.svelte';
	import Values from '#lib/components/kit/words/Values.svelte';
	import Words from '#lib/components/kit/words/Words.svelte';
	import { STRATEGY_NAMES, answered, kitReason, materialTexts, voiceBrief, whereFrom, wordLists } from '#lib/components/kit/words/words.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { EXPORT_GROUPS, EXPORT_GROUP_NAMES } from '#lib/exports.ts';
	import { lookOf } from '#lib/theme.ts';
	import { CHAPTERS, type ChapterId } from './chapters.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit on paper: one long page made for A4, which the server renders to
	 * `brand-guidelines.pdf` with Chromium, and which prints the same from a browser. It is what a
	 * printer or an agency gets who never opens this site, so it stands on its own: a cover with
	 * the logo, the contents with page numbers, every chapter on a new page, every colour with its
	 * values, and nothing left that only works on a screen (copy buttons, replays, links to the
	 * studio). The chapters are the kit's own components; only the frame around them is drawn here.
	 *
	 * Always light: paper is. The dark values are printed in the colour tables.
	 */
	let { data }: PageProps = $props();
	// The comparison with competitors, and a reason that names them, are the team's working material:
	// a published brand's PDF fetched by anyone carries none of it (as the Story and Colours pages).
	const team = useTeam();

	const draft = $derived(data.draft);
	const look = $derived(lookOf(draft));
	const copy = $derived(draft ? copyOf(draft) : null);
	// The cover's line under the name: the brand's own headline, or a short sentence of its story; never one cut off.
	const tagline = $derived.by(() => {
		if (!draft) return undefined;
		const { headline, body } = heroWords(draft);
		if (headline !== draft.name) return headline;
		return body && body.length <= 160 ? body : undefined;
	});
	const name = $derived(draft?.name ?? 'Brand guidelines');
	const date = $derived(longDate(data.published?.at ?? data.asOf));

	/**
	 * The page box: A4, page numbers and the brand's name in the margins, set in the brand's text
	 * face, and a cover without margins. Margin boxes cannot read the page's variables, so the
	 * values go in as they are, cleaned of anything that could end the rule: a family name keeps
	 * letters, digits, spaces and dashes, colours are written out as hex.
	 */
	const pageCss = $derived.by(() => {
		const family = look.fonts.body.family.replace(/[^\p{L}\p{N} -]/gu, '').trim();
		const fallback = /serif/i.test(look.fonts.body.fallback) && !/sans/i.test(look.fonts.body.fallback) ? 'serif' : 'sans-serif';
		const font = family ? `"${family}", ${fallback}` : fallback;
		const colour = (css: string, otherwise: string) => formatHex(css) ?? otherwise;
		const muted = colour(look.colors.light['muted-foreground'], '#666666');
		const ground = colour(look.colors.light.background, '#ffffff');
		const title = `${name} brand guidelines`.replace(/["\\<>\n\r]/g, '');
		const box = `font-family: ${font}; font-size: 8pt; color: ${muted};`;
		return [
			`@page { size: A4; margin: 18mm 16mm 20mm; background: ${ground}; @bottom-left { content: "${title}"; ${box} } @bottom-right { content: counter(page); ${box} } }`,
			'@page cover { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }',
			// The renderer prints at a scale (more of the brand fits a line); the cover still fills A4.
			`.cover { height: ${(297 / data.scale).toFixed(2)}mm; }`,
			`html { background: ${ground}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }`
		].join('\n');
	});

	const sheet = $derived(data.sheet);
	const s = $derived(draft?.strategy ?? {});
	const values = $derived(draft?.chosen.values ?? []);

	// Logo
	const versions = $derived(versionsOf(data.exports));
	const animated = $derived(availableFile(data.exports, ANIMATED));
	const GROUND_NAMES: Record<GroundName, string> = { light: 'Light background', dark: 'Dark background', brand: 'Brand colour' };
	const grounds = $derived(
		(['light', 'dark', 'brand'] as const).map((ground) => {
			const share = data.measure ? data.measure.reads[ground] : 1;
			const version = forGround(data.exports, ground, data.brandTextIsLight, share >= READS_WELL);
			return {
				ground,
				src: version ? at(version.href) : (data.logo ?? ''),
				file: version?.file ?? 'logo.svg',
				lost: !version && share < READS_WELL
			};
		})
	);

	// Type
	const fonts = $derived(look.fonts);
	const scale = $derived(typeScale(fonts));
	const faces = $derived(facesOf(fonts));
	const rules = $derived(typeRules(fonts, scale));

	// Voice
	const voice = $derived(draft?.chosen.voice);
	const words = $derived(wordLists(materialTexts(draft, data.sources)));
	const brief = $derived(draft && voice ? voiceBrief(draft, words) : '');
	const slug = $derived(name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand');

	// Imagery: the brand's own pictures, as many as fit two pages; films by their still.
	const media = $derived(mediaOf(data.sources));
	const stills = $derived(media.filter((item) => item.kind === 'image' || item.poster).slice(0, 12));

	// Files
	const kitAddress = $derived(`${data.origin}${at('/kit')}`);
	const groups = $derived(
		EXPORT_GROUPS.map((group) => ({
			group,
			title: EXPORT_GROUP_NAMES[group],
			// The zip is what these files come in; the contents page names it.
			ready: data.exports.filter((entry) => entry.group === group && !entry.unavailable && entry.file !== 'brand-kit.zip'),
			missing: data.exports.filter((entry) => entry.group === group && entry.unavailable && entry.file !== 'brand-kit.zip')
		})).filter((entry) => entry.ready.length || entry.missing.length)
	);
	const zip = $derived(availableFile(data.exports, 'brand-kit.zip'));

	const pdfFile = $derived(availableFile(data.exports, 'brand-guidelines.pdf'));
	const numberOf = (id: ChapterId) => String(CHAPTERS.findIndex((chapter) => chapter.id === id) + 1).padStart(2, '0');
	const open = $derived(draft ? STRATEGY_FIELDS.filter((field) => !answered(s).includes(field)) : []);
</script>

<svelte:head>
	<title>{name} brand guidelines</title>
	<!-- Built above from cleaned values only; see `pageCss`. -->
	{@html `<style>${pageCss}</style>`}
</svelte:head>

{#snippet notYet(what: string)}
	<p class="text-base/7 text-muted-foreground italic">{what}</p>
{/snippet}

{#snippet opener(id: ChapterId, lead: string)}
	{@const chapter = CHAPTERS.find((entry) => entry.id === id)!}
	<header class="opener mb-12 border-b-2 border-foreground pb-8">
		<p class="eyebrow text-muted-foreground">Chapter {numberOf(id)}</p>
		<!-- An h1 each: the PDF's outline takes its top level from them, and the contents its page numbers (`exports/kit/pdf.ts`). -->
		<h1 class="heading mt-3 text-6xl/none">{chapter.title}</h1>
		<p class="mt-5 max-w-[56ch] text-lg/7 text-pretty text-muted-foreground">{lead}</p>
	</header>
{/snippet}

<!-- The landmark of the bare page. -->
<main class="kit-print bg-muted @container print:bg-transparent">
	<!-- Only on screen: what this page is, and the file it becomes. -->
	<div class="no-print mx-auto flex w-[min(210mm,100%)] flex-wrap items-center justify-between gap-3 px-4 sm:px-0">
		<p class="text-sm text-muted-foreground">{draft ? `The ${draft.name} guidelines as they print, sheet by sheet.` : 'The guidelines as they print.'}</p>
		<div class="flex flex-wrap gap-2">
			{#if draft && pdfFile}<Button href={at(pdfFile.href)} size="sm">Download the PDF</Button>{/if}
			<Button href={at('/kit')} variant="outline" size="sm">Back to the guidelines</Button>
		</div>
	</div>
	<!-- Cover -->
	<section class="cover relative flex flex-col overflow-hidden bg-background text-foreground" aria-label="Cover">
		<div class="flex flex-1 flex-col justify-between px-6 pt-10 pb-8 sm:px-[18mm] sm:pt-[22mm] sm:pb-[16mm]">
			<p class="eyebrow text-muted-foreground">Brand guidelines</p>
			<div class="grid gap-10">
				{#if data.logo}
					<Ground {look} ground="light" class="h-[70mm] justify-start">
						<img src={data.logo} alt="{name} logo" class="h-full w-auto max-w-full object-contain object-left sm:max-w-[150mm]" />
					</Ground>
				{/if}
				<div>
					<p class="heading text-7xl/[0.95] wrap-anywhere">{name}</p>
					{#if tagline}
						<p lang={draft?.language} class="mt-6 max-w-[28ch] text-3xl/tight text-pretty text-muted-foreground">{tagline}</p>
					{/if}
				</div>
			</div>
			<div class="grid gap-1 text-sm text-muted-foreground">
				{#if !draft}
					<p>No brand has been started yet: these pages fill in as it is decided.</p>
				{:else if data.published}
					<p>Published {date}.</p>
				{:else}
					<p>Draft as of {date}.{data.complete ? '' : ` Not every part is decided yet; what is open says so where it belongs.`}</p>
				{/if}
				<p>The same guidelines online: <span class="font-mono text-foreground">{kitAddress}</span></p>
			</div>
		</div>
		<!-- The brand's colours as a band along the foot of the cover. -->
		<div class="flex h-[22mm]" aria-hidden="true">
			<div class="flex-[5] bg-primary"></div>
			<div class="flex-[2] bg-accent"></div>
			<div class="flex-[2] bg-secondary"></div>
			<div class="flex-1 bg-foreground"></div>
		</div>
	</section>

	{#if !draft}
		<section class="chapter">
			<p class="heading text-3xl">Nothing to print yet.</p>
			<p class="mt-3 max-w-[56ch] text-muted-foreground">
				Once a brand is started, its story, logo, colours, typefaces, voice, imagery and motion are set here as a printed guideline.
			</p>
		</section>
	{:else}
		<!-- Contents -->
		<section class="chapter" aria-label="Contents">
			<p class="eyebrow text-muted-foreground">{name} brand guidelines</p>
			<p class="heading mt-3 text-5xl/none">Contents</p>
			<ol class="mt-12 grid border-t border-border">
				{#each CHAPTERS as chapter, i (chapter.id)}
					{@const page = data.pages[i]}
					<li class="border-b border-border">
						<a href="#{chapter.id}" class="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-baseline gap-x-4 py-4">
							<span class="font-mono text-sm text-muted-foreground tabular-nums">{String(i + 1).padStart(2, '0')}</span>
							<span>
								<span class="heading block text-2xl/tight">{chapter.title}</span>
								<span class="mt-1 block text-sm text-muted-foreground">{chapter.what}</span>
							</span>
							<span class="font-mono text-sm tabular-nums">{page ?? ''}</span>
						</a>
					</li>
				{/each}
			</ol>
			<div class="mt-12 grid max-w-[62ch] gap-3 text-sm/6 text-muted-foreground">
				<p>
					These are the guidelines of {name}: what the brand stands for, and how it looks, sounds and moves. They are made from the
					same decisions as the brand’s design files, so a colour or a size printed here is the one in the files.
				</p>
				<p>
					Colours are given as HEX, RGB, HSL and OKLCH from the screen colour. CMYK values are approximate: for print, work from the
					HEX value with your printer’s profile, and ask for a proof.
				</p>
				{#if zip}
					<p>Every file named in these pages comes with them in <span class="font-mono text-foreground">{zip.file}</span>.</p>
				{/if}
			</div>
		</section>

		<!-- 01 Story -->
		<section class="chapter" id="story">
			{@render opener('story', `Why ${draft.name} exists, whom it serves, who stands next to it, and the values everything else follows from.`)}
			{#if open.length === STRATEGY_FIELDS.length}
				<div class="mb-14">{@render notYet('The strategy is not written yet.')}</div>
			{:else}
				{@const from = whereFrom(draft.origins?.strategy, data.sources, team())}
				<Section id="purpose" title="Purpose" note="Why the brand exists, beyond what it sells.">
					{#if s.purpose}
						<blockquote class="border-s-2 border-primary ps-6">
							<p class="heading max-w-[26ch] text-4xl/[1.12] text-pretty">{s.purpose}</p>
						</blockquote>
					{:else}{@render notYet('Not written yet.')}{/if}
					{#if from}<p class="mt-4 max-w-[62ch] text-sm/6 text-muted-foreground">{from}</p>{/if}
				</Section>
				<Section id="direction" title="Mission, vision, audience">
					<div class="border-b border-border">
						{#each ['mission', 'vision', 'audience'] as const as field (field)}
							<Entry label={STRATEGY_NAMES[field]}>
								{#if s[field]}<p class="max-w-[60ch] text-xl/8 text-pretty">{s[field]}</p>{:else}{@render notYet('Not written yet.')}{/if}
							</Entry>
						{/each}
					</div>
				</Section>
				<Section id="positioning" title="Positioning" note={team() ? `Where ${draft.name} stands, and next to whom.` : `Where ${draft.name} stands.`}>
					{#if s.positioning}<p class="max-w-[60ch] text-xl/8 text-pretty">{s.positioning}</p>{:else}{@render notYet('Not written yet.')}{/if}
					{#if team() && s.competitors?.length}
						<h3 class="eyebrow mt-10 mb-3 text-muted-foreground">Next to whom</h3>
						<Competitors name={draft.name} competitors={s.competitors} anchor={draft.chosen.colors?.recipe.anchor} />
					{/if}
				</Section>
				<Section id="personality" title="Personality" note="If {draft.name} were a person, this is how it would come across.">
					{#if s.personality?.length}
						<ul class="flex flex-wrap items-baseline gap-x-8 gap-y-2">
							{#each s.personality as trait (trait)}<li class="heading text-3xl/tight">{trait}</li>{/each}
						</ul>
					{:else}{@render notYet('Not written yet.')}{/if}
				</Section>
			{/if}
			<Section id="values" title="Values" note="What the brand holds to. Every decision in these pages is checked against them.">
				{#if values.length}<Values {values} />{:else}{@render notYet('The values are not decided yet.')}{/if}
			</Section>
		</section>

		<!-- 02 Logo -->
		<section class="chapter" id="logo">
			{@render opener('logo', `The ${draft.name} logo on its grounds, in every version, with the space it needs, the smallest size it holds up at, and what never to do with it.`)}
			{#if !data.logo}
				{@render notYet('No logo is chosen yet.')}
			{:else}
				<div style:--logo={`url("${data.logo}")`}>
					<Section id="grounds" title="On light, dark and the brand colour">
						<div class="grid gap-4 sm:grid-cols-3">
							{#each grounds as ground (ground.ground)}
								<figure class="grid min-w-0 grid-cols-1 content-start gap-2">
									<Ground {look} ground={ground.ground} class="aspect-[4/3] rounded-lg border border-border p-6">
										<img src={ground.src} alt="{name} logo on the {GROUND_NAMES[ground.ground].toLowerCase()}" class="max-h-full w-auto max-w-full object-contain" />
									</Ground>
									<figcaption class="grid gap-0.5 text-sm">
										<span class="font-medium">{GROUND_NAMES[ground.ground]}</span>
										<span class="font-mono text-xs text-muted-foreground">{ground.file}</span>
										{#if ground.lost}<span class="text-destructive">Parts of the logo get lost here: use a one-colour version.</span>{/if}
									</figcaption>
								</figure>
							{/each}
						</div>
					</Section>

					{#if data.story}
						{@const story = data.story}
						<Section id="idea" title="The idea behind it">
							<div class="max-w-[62ch]">
								{#if draft.origins?.logo && draft.origins.logo.from !== 'generated'}
									<p class="heading text-3xl/tight">The logo {name} already uses.</p>
									<p class="mt-3 text-muted-foreground">
										Taken from the brand’s own material.{draft.origins.logo.note ? ` ${draft.origins.logo.note}` : ''}
									</p>
								{:else}
									{#if story.pitch}<p class="heading text-3xl/tight">{story.pitch}</p>{/if}
									<p class="mt-3 text-muted-foreground">
										{#if story.stylised}
											A flat geometric mark of {story.subject}, designed in the brand’s colours with few shapes, so it reads at the size of a
											browser tab.
										{:else}
											A drawing of {story.subject}: one real thing everyone recognises, set beside the name {name}.
										{/if}
									</p>
								{/if}
							</div>
						</Section>
					{/if}

					<Section id="versions" title="Every version" note="Each version for the place it is made for. The file names are those in the logo folder of the files.">
						<div class="grid gap-4 sm:grid-cols-3">
							{#each versions as version (version.file)}
								<VersionCard {version} {look} origin={data.origin} {name} />
							{/each}
						</div>
					</Section>

					<Section
						id="clear-space"
						title="Clear space"
						note={data.measure
							? `Keep a band of x free on every side: x is a quarter of the logo’s ${data.measure.box.width >= data.measure.box.height ? 'height' : 'width'}, measured from the drawing itself (${Math.round(clearSpace(data.measure.box).x)} units of the file). Nothing enters it: no text, no edge, no other logo.`
							: 'Keep a band of x free on every side: x is a quarter of the logo’s shorter side. Nothing enters it: no text, no edge, no other logo.'}
					>
						<div class="no-break"><ClearSpace measure={data.measure} {look} {name} /></div>
					</Section>

					<Section
						id="minimum-size"
						title="Smallest size"
						note={`Never smaller than ${minimum(data.measure?.box ?? { x: 0, y: 0, width: 1, height: 1 }).screen} pixels wide on screen, or ${minimum(data.measure?.box ?? { x: 0, y: 0, width: 1, height: 1 }).print} mm in print.`}
					>
						<div class="no-break"><MinimumSize measure={data.measure} {look} {name} /></div>
					</Section>

					<Section id="misuse" title="What not to do" note="The logo is only ever used as it is in the files.">
						<Misuse measure={data.measure} {look} {name} headline={copy?.headline ?? name} />
					</Section>

					{#if animated}
						<Section id="animated" title="In motion">
							<p class="max-w-[62ch] text-muted-foreground">
								{data.story?.motion ? `${data.story.motion}. ` : ''}The animated logo is <span class="font-mono text-foreground">{animated.file}</span>: an SVG with its
								animation inside, for the places where the logo greets someone, once. Everywhere else, the still logo.
							</p>
						</Section>
					{/if}
				</div>
			{/if}
		</section>

		<!-- 03 Colours -->
		<section class="chapter" id="colours">
			{@render opener('colours', sheet?.title ? `${sheet.title}. ${kitReason(sheet.reason, draft, team())}`.trim() : `Every colour of ${draft.name} with its values and its role, in light and dark, with contrast.`)}
			{#if !sheet}
				{@render notYet('The colours are not decided yet.')}
			{:else}
				<Section id="brand-colours" title="The brand colours" note="Each card shows the colour in light above and in dark below, with its values in light.">
					<BrandColours colours={sheet.brand} mode="light" />
					<p class="mt-4 max-w-2xl text-sm text-muted-foreground">
						<span aria-hidden="true">*</span> CMYK is an approximation, worked out from the screen colour without a colour profile. A printer converts
						with the profile of its paper and press and gets other numbers: work from the HEX value (or a Pantone match the printer chooses)
						and ask for a proof.
					</p>
				</Section>
				<Section id="roles" title="Every role, light and dark" note="The theme’s colour roles as shadcn/ui names them, each on the background of its own mode.">
					<RoleTable groups={sheet.roles} {look} />
				</Section>
				<Section id="contrast" title="Text on backgrounds" note="Measured the WCAG 2 way: 4.5 to 1 for any text (AA), 7 to 1 for AAA, 3 to 1 is enough only for large text and shapes.">
					<ContrastTable pairs={sheet.pairs} {look} sample={copy?.headline ?? name} />
				</Section>
				<Section id="charts" title="Chart colours" note="Five colours for data, in this order.">
					<ChartColours charts={sheet.charts} {look} />
				</Section>
				<Section id="proportions" title="How much of each" note="Roughly how much of a page each colour covers. The brand colour is strongest when it is rare.">
					<Proportions shares={sheet.shares} />
				</Section>
				<Section id="origin" title="Where the palette came from">
					<PaletteOrigin {sheet} showReason={team()} />
				</Section>
			{/if}
		</section>

		<!-- 04 Typography -->
		<section class="chapter" id="typography">
			{@render opener(
				'typography',
				faces.length === 1
					? `${fonts.heading.family} sets everything.`
					: fonts.heading.family === fonts.body.family
						? `${fonts.heading.family} for headings and text, ${fonts.mono.family} for code.`
						: `${fonts.heading.family} for headings, ${fonts.body.family} for text, ${fonts.mono.family} for code.`
			)}
			{#if !draft.chosen.fonts}
				<div class="mb-10">{@render notYet('The typefaces are not decided yet: these pages show the theme’s default faces until they are.')}</div>
			{/if}
			<Section id="together" title="Headings and text together" note="A page of the brand as it is set: every line is a step of the scale.">
				<SetTogether {draft} {scale} copy={copy!} />
			</Section>
			<Section id="faces" title={faces.length === 1 ? 'The typeface' : 'The typefaces'} note="Each face with its weights and characters, and where it loads from.">
				<div class="grid grid-cols-1 gap-6">
					{#each faces as entry (entry.face.family)}
						<FaceSpecimen {entry} sample={copy!.headline} origin={data.origin} />
					{/each}
				</div>
			</Section>
			<Section id="scale" title="The scale" note={`Text at ${scale.base} px, headings stepping up by ${scale.ratio}, a ${scale.ratioName}. ${scale.reason}`}>
				<ScaleTable {scale} {fonts} copy={copy!} sample={copy!.headline} />
			</Section>
			<Section id="type-rules" title="Rules" note="How the faces are set, so that everything written in them looks like one brand.">
				<TypeRules {rules} {scale} copy={copy!} />
			</Section>
			<Section id="code" title={`Code: ${fonts.mono.family}`} note="The monospace, for code, commands and values people copy.">
				<CodeSpecimen {fonts} {scale} />
			</Section>
		</section>

		<!-- 05 Voice -->
		<section class="chapter" id="voice">
			{@render opener(
				'voice',
				voice?.traits.length
					? `${voice.traits.map((trait) => trait.trait).join(', ')}. How ${draft.name} speaks, with lines to write by.`
					: `How ${draft.name} speaks, with lines to write by.`
			)}
			{#if !voice}
				{@render notYet('The voice is not decided yet.')}
			{:else}
				<Section id="samples" title="In its own words" note="A headline, the paragraph under it, and the button that ends it.">
					<Samples {voice} name={draft.name} />
				</Section>
				<Section id="voice-rules" title="Rules to write by" note="Each trait of the voice as a rule, cut into what to do and what not to.">
					<Rules traits={voice.traits} />
				</Section>
				{#if words.use.length || words.avoid.length}
					<Section id="words" title="Words" note="Words the brand’s own material says to use or to avoid, with the sentence that says so.">
						<Words use={words.use} avoid={words.avoid} />
					</Section>
				{/if}
				<Section id="brief" title="Brief for writers" note="Everything above in one text, for a writer or a model that writes for {draft.name}.">
					<Brief text={brief} name="{slug}-voice.md" />
				</Section>
			{/if}
		</section>

		<!-- 06 Imagery -->
		<section class="chapter" id="imagery">
			{@render opener('imagery', `What ${draft.name}’s pictures look like, and how to ask for new ones.`)}
			{#if draft.chosen.imagery}
				<Section id="style" title="The style">
					<ImageryStyle {draft} sources={data.sources} />
				</Section>
			{:else}
				<div class="mb-10">{@render notYet('The imagery style is not decided yet.')}</div>
			{/if}
			{#if stills.length}
				<Section id="pictures" title="The brand’s own pictures" note={media.length > stills.length ? `${stills.length} of ${media.length}, from the brand’s sources.` : 'From the brand’s sources.'}>
					<div class="grid gap-4 sm:grid-cols-3">
						{#each stills as item (item.key)}
							<figure class="grid min-w-0 grid-cols-1 content-start gap-1.5">
								<img src={at(item.poster ?? item.src)} alt={item.alt || item.title} class="aspect-[4/3] w-full rounded-md border border-border bg-muted object-cover" />
								<figcaption class="text-xs/5 text-muted-foreground">
									<span class="block truncate text-foreground">{item.title}</span>
									<span class="block truncate">{item.kind === 'video' ? 'Film, ' : ''}{sizeOf(item) || item.sourceName}</span>
								</figcaption>
							</figure>
						{/each}
					</div>
				</Section>
			{/if}
			{#if draft.chosen.imagery}
				<Section id="new-pictures" title="Asking for new pictures" note="Hand these on, so new pictures match the brand.">
					<!-- Blocks, not a grid, on paper: Chromium left an empty frame of a grid item it moved to the next page. -->
					<div class="grid items-start gap-5 print:block print:space-y-5">
						<BriefCard {draft} />
						<PromptCard {draft} />
					</div>
				</Section>
			{/if}
		</section>

		<!-- 07 Motion -->
		<section class="chapter" id="motion">
			{@render opener('motion', `How things move in ${draft.name}: one speed and one curve for everything, from a button to the logo.`)}
			{#if !draft.chosen.motion}
				<div class="mb-10">{@render notYet('The motion is not decided yet: shown with the default until it is.')}</div>
			{/if}
			<Section id="speed" title="Speed and curve">
				<div class="no-break grid items-start gap-10 sm:grid-cols-[1fr_16rem]">
					<div class="grid content-start gap-6">
						<div class="flex flex-wrap items-end gap-x-10 gap-y-5">
							<div>
								<p class="eyebrow text-muted-foreground">Duration</p>
								<p class="heading mt-1 text-6xl/none">{look.motion.duration}</p>
							</div>
							<div class="min-w-0">
								<p class="eyebrow text-muted-foreground">Easing</p>
								<p class="mt-1 font-mono text-lg break-all">{look.motion.easing}</p>
							</div>
						</div>
						{#if look.motion.entrance}
							<div class="grid gap-2 border-t border-border pt-5">
								<p class="eyebrow text-muted-foreground">Entrances</p>
								<p class="flex flex-wrap items-baseline gap-x-6 gap-y-2">
									<span class="heading text-2xl/none">{look.motion.entrance.duration}</span>
									<span class="font-mono text-sm break-all">{look.motion.entrance.easing}</span>
								</p>
								<p class="text-sm text-muted-foreground">{ENTRANCE_NOTE}</p>
							</div>
						{/if}
						<div class="grid gap-1.5 border-t border-border pt-5">
							<p class="font-medium">{look.motion.title}</p>
							<p class="text-muted-foreground">{look.motion.note}</p>
							{#if draft.chosen.motion}<Origin {draft} area="motion" sources={data.sources} />{/if}
						</div>
						<ul class="grid gap-2 text-sm/6 text-muted-foreground">
							<li>Use the one duration for everything small: a colour, a button, a switch, a menu.</li>
							<li>Something large or far (a sheet, a page) may take up to twice as long, on the same curve.</li>
							<li>Leaving is as quick as arriving, or quicker. Nothing waits for an animation to finish.</li>
						</ul>
					</div>
					<MotionCurve motion={look.motion} />
				</div>
			</Section>
			<Section id="motion-values" title="For other tools" note="The same speed and curve for code, design and animation tools.">
				<MotionSnippets motion={look.motion} />
			</Section>
			<Section id="reduced" title="Reduced motion" note="When a reader’s system asks for less motion, nothing slides, grows or swings: things still change, but fade in place. The logo stands still.">
				<CodeBlock label="CSS" note="At the end of the stylesheet." text={REDUCED_CSS} />
			</Section>
		</section>

		<!-- 08 Files -->
		<section class="chapter" id="files">
			{@render opener('files', `The files that come with these guidelines. Each is also at ${data.origin}${at('/brand/export/')}, followed by its name.`)}
			{#each groups as group (group.group)}
				<Section id="files-{group.group}" title={group.title}>
					<table class="w-full border-collapse text-sm">
						<tbody>
							{#each group.ready as entry (entry.file)}
								<tr class="border-t border-border align-baseline">
									<td class="w-[38%] py-2.5 pe-4 font-mono text-xs break-all">{entry.file}</td>
									<td class="py-2.5">
										<span class="font-medium">{entry.title}.</span>
										<span class="text-muted-foreground">{entry.what}</span>
									</td>
								</tr>
							{/each}
							{#each group.missing as entry (entry.file)}
								<tr class="border-t border-border align-baseline text-muted-foreground">
									<td class="w-[38%] py-2.5 pe-4 font-mono text-xs break-all">{entry.file}</td>
									<td class="py-2.5"><span class="italic">Not available yet:</span> {entry.unavailable}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</Section>
			{/each}
			<p class="mt-4 max-w-[62ch] text-sm/6 text-muted-foreground">
				{#if data.published}Published {date}.{:else}Draft as of {date}; the online guidelines at {kitAddress} are always the current version.{/if}
			</p>
		</section>
	{/if}
</main>

<style>
	/*
	 * The frame of the printout. On screen the page reads as A4 sheets in a column; in print the
	 * browser cuts it into pages. Each chapter starts on a new page, and nothing that belongs
	 * together (a card, a figure, a table row, a heading and what follows it) is cut in half.
	 */
	.cover {
		page: cover;
		break-after: page;
	}
	.chapter {
		break-before: page;
	}
	/* On screen: the sheets one under the other, as they will print. */
	@media screen {
		.kit-print {
			display: grid;
			/* One column no wider than the window, however wide a picture or a wordmark is drawn. */
			grid-template-columns: minmax(0, 1fr);
			gap: 2rem;
			padding-block: 2rem;
		}
		.cover,
		.chapter {
			width: min(210mm, 100%);
			margin-inline: auto;
			background: var(--background);
			box-shadow: var(--shadow-md);
		}
		.chapter {
			padding: 2rem 1rem;
		}
	}
	@media screen and (min-width: 640px) {
		.chapter {
			padding: 18mm 16mm 20mm;
		}
	}
	.opener {
		break-after: avoid;
	}
	/* Boxes the kit's components draw (cards, rows of a table, a code block with its label) stay whole. */
	.kit-print :global(:is(figure, article, tr, li, blockquote, dl > div, h1, h2, h3, .rounded-md, .rounded-lg, .rounded-xl, .rounded-lg > :not(pre), [role='tabpanel'], div:has(> .relative > pre))) {
		break-inside: avoid;
	}
	.no-break {
		break-inside: avoid;
	}
	.kit-print :global(:is(h1, h2, h3)),
	.kit-print :global(section > div:first-child) {
		break-after: avoid;
	}
	.kit-print :global(*) {
		-webkit-print-color-adjust: exact;
		print-color-adjust: exact;
	}
</style>
