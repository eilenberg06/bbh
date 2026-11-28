<script lang="ts">
	import type { Draft, OptionStep, StepValue } from '#lib/brand.ts';
	import type { Look } from '#lib/theme.ts';
	import ColorsSpecimen from './ColorsSpecimen.svelte';
	import FontsSpecimen from './FontsSpecimen.svelte';
	import ImagerySpecimen from './ImagerySpecimen.svelte';
	import { copyOf } from './kit.ts';
	import MotionSpecimen from './MotionSpecimen.svelte';
	import RoundnessSpecimen from './RoundnessSpecimen.svelte';
	import SurfaceSpecimen from './SurfaceSpecimen.svelte';
	import VoiceSpecimen from './VoiceSpecimen.svelte';

	/**
	 * What one step's value looks like, whether it is an option or the decision. It draws in the
	 * look that is in scope; `look` is only needed to show a palette in both light and dark.
	 */
	let {
		draft,
		step,
		value,
		look,
		detail = false
	}: { draft: Draft; step: OptionStep; value: StepValue[OptionStep]; look: Look; detail?: boolean } = $props();

	const copy = $derived(copyOf(draft));
	const name = $derived(draft.name);
	// `step` says which kind of value this is; the type system cannot follow that across a prop.
	const as = <S extends OptionStep>() => value as StepValue[S];
</script>

{#if step === 'fonts'}
	<FontsSpecimen fonts={as<'fonts'>()} {copy} />
{:else if step === 'colors'}
	<ColorsSpecimen {look} palette={as<'colors'>()} {name} {copy} {detail} />
{:else if step === 'roundness'}
	<RoundnessSpecimen roundness={as<'roundness'>()} {name} {copy} />
{:else if step === 'surface'}
	<SurfaceSpecimen surface={as<'surface'>()} {name} {copy} />
{:else if step === 'motion'}
	<MotionSpecimen motion={as<'motion'>()} {copy} />
{:else if step === 'voice'}
	<VoiceSpecimen voice={as<'voice'>()} />
{:else if step === 'imagery'}
	<ImagerySpecimen imagery={as<'imagery'>()} />
{/if}
