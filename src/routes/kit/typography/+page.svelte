<script lang="ts">
	import { at } from '#lib/at.ts';
	import { pageHref } from '#lib/components/kit/shell/nav.ts';
	import { CONFIDENT } from '#lib/brand.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import CodeSpecimen from '#lib/components/kit/typography/CodeSpecimen.svelte';
	import FaceSpecimen from '#lib/components/kit/typography/FaceSpecimen.svelte';
	import ScaleTable from '#lib/components/kit/typography/ScaleTable.svelte';
	import SetTogether from '#lib/components/kit/typography/SetTogether.svelte';
	import TypeRules from '#lib/components/kit/typography/TypeRules.svelte';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { facesOf } from '#lib/components/kit/typography/faces.ts';
	import { typeRules } from '#lib/components/kit/typography/rules.ts';
	import { kitReason } from '#lib/components/kit/words/words.ts';
	import { scaleCss, scaleTailwind, typeScale } from '#lib/components/kit/typography/scale.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { lookOf } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Typography page: the faces as specimens, the scale from display to caption (each
	 * step copies its CSS), headings and text set together, the rules, and the monospace. Before the
	 * fonts are decided it shows the theme's default faces and says so.
	 */
	let { data }: PageProps = $props();

	const draft = $derived(data.draft);
	const fonts = $derived(lookOf(draft).fonts);
	const decided = $derived(Boolean(draft?.chosen.fonts));
	const scale = $derived(typeScale(fonts));
	const faces = $derived(facesOf(fonts));
	const rules = $derived(typeRules(fonts, scale));
	const copy = $derived(draft ? copyOf(draft) : { headline: 'Brand kit', body: '', button: 'Get started' });
	const team = useTeam();

	// Words a person types to see in every face; the brand's headline until then.
	let typed = $state('');
	const sample = $derived(typed.trim() || copy.headline);

	const lead = $derived(
		faces.length === 1
			? `${fonts.heading.family} sets everything.`
			: fonts.heading.family === fonts.body.family
				? `${fonts.heading.family} for headings and text, ${fonts.mono.family} for code.`
				: `${fonts.heading.family} for headings, ${fonts.body.family} for text, ${fonts.mono.family} for code.`
	);

	/** Where the decision came from, in a sentence; nothing before it is made. */
	const provenance = $derived.by(() => {
		if (!draft || !decided) return '';
		const origin = draft.origins?.fonts;
		if (origin?.from === 'captured') {
			const sure = origin.confidence >= CONFIDENT ? '' : ' Not certain yet: the brand team should confirm it.';
			return `Read from the brand's own material${origin.note ? `: ${origin.note}` : ''}.${sure}`;
		}
		if (origin?.from === 'person') return `Given by the brand team${origin.note ? `: ${origin.note}` : ''}.`;
		const reason = draft.reasons.fonts;
		if (!reason) return '';
		const why = kitReason(reason.reason, draft, team());
		return `Chosen from three proposals: ${reason.title}.${why ? ` ${why}` : ''}`;
	});
	const stale = $derived(Boolean(draft?.stale.includes('fonts')));
	const theme = $derived(data.exports.find((entry) => entry.file === 'theme.css' && !entry.unavailable));
</script>

<svelte:head>
	<title>Typography · {draft?.name ?? 'Brand kit'}</title>
</svelte:head>

<PageHeader eyebrow="Typography" title={draft ? `${draft.name} type` : 'Typography'} lead={decided ? lead : undefined}>
	{#snippet actions()}
		<CopyButton text={scaleCss(scale, fonts)} label="Copy scale as CSS" />
		<CopyButton text={scaleTailwind(scale)} label="Copy as Tailwind" />
		{#if theme}
			<a class="inline-flex h-7 items-center rounded-md border border-border bg-background px-2 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground" href={at(theme.href)} download
				>theme.css</a
			>
		{/if}
	{/snippet}
</PageHeader>

{#if !decided}
	<div class="mb-10 rounded-lg border-(length:--border-width) border-dashed border-border bg-muted/50 p-5 text-sm">
		<p class="font-medium">The typefaces are not decided yet.</p>
		<p class="mt-1 text-muted-foreground">
			Until they are, the theme uses its defaults, and this page shows them: {lead}
			{#if team()}Decide the fonts in the <a class="font-medium text-foreground underline underline-offset-4" href={at('/studio?view=fonts')}>studio</a>, and it follows.{/if}
		</p>
	</div>
{:else if provenance || stale}
	<div class="mb-10 grid gap-1 text-sm text-muted-foreground">
		{#if provenance}<p class="max-w-[75ch]">{provenance}</p>{/if}
		{#if stale}
			<p>An earlier decision changed after these faces were picked; they are marked for a second look{#if team()} in the <a class="underline underline-offset-4" href={at('/studio?view=fonts')}>studio</a>{/if}.</p>
		{/if}
	</div>
{/if}

<Section id="together" title="Headings and text together" note="A page of the brand as it is set: every line is a step of the scale below.">
	{#if draft}<SetTogether {draft} {scale} {copy} />{/if}
</Section>

<Section id="faces" title={faces.length === 1 ? 'The typeface' : 'The typefaces'} note="Each face with its weights, characters, and what to copy to load it.">
	{#snippet actions()}
		<div class="grid gap-1">
			<Label for="type-sample" class="eyebrow text-muted-foreground">Try your own words</Label>
			<Input id="type-sample" class="w-64 max-w-full" placeholder={copy.headline} bind:value={typed} />
		</div>
	{/snippet}
	<div class="grid grid-cols-1 gap-6">
		{#each faces as entry (entry.face.family)}
			<FaceSpecimen {entry} {sample} origin={data.origin} warnings={data.fontWarnings[entry.face.family] ?? []} />
		{/each}
	</div>
</Section>

<Section
	id="scale"
	title="The scale"
	note={`The scale the theme's components imply: text at ${scale.base} px, buttons and inputs at 14 px, badges at 12 px, and headings stepping up by ${scale.ratio}, a ${scale.ratioName}. ${scale.reason} On phones headings step by ${scale.minRatio}. Tap or click a step to copy its CSS.`}
>
	<ScaleTable {scale} {fonts} {copy} {sample} />
</Section>

<Section id="rules" title="Rules" note="How the faces are set, so that everything written in them looks like one brand.">
	<TypeRules {rules} {scale} {copy} />
</Section>

<Section id="code" title={`Code: ${fonts.mono.family}`} note="The monospace, for code, commands and values people copy.">
	<CodeSpecimen {fonts} {scale} />
</Section>

<p class="no-print text-sm text-muted-foreground">
	The same type is in the theme and the tokens: see <a class="underline underline-offset-4" href={pageHref(at('/kit/downloads'), data.mode, data.home)}>Downloads</a>.
</p>
