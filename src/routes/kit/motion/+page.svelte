<script lang="ts">
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { onMount } from 'svelte';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import AnimatedLogo from '#lib/components/kit/media/AnimatedLogo.svelte';
	import CodeBlock from '#lib/components/kit/media/CodeBlock.svelte';
	import MotionCurve from '#lib/components/kit/media/MotionCurve.svelte';
	import MotionExamples from '#lib/components/kit/media/MotionExamples.svelte';
	import MotionSnippets from '#lib/components/kit/media/MotionSnippets.svelte';
	import Origin from '#lib/components/kit/media/Origin.svelte';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import Missing from '#lib/components/kit/words/Missing.svelte';
	import { ENTRANCE_NOTE, REDUCED_CSS, durationMs } from '#lib/components/kit/media/motion.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { lookOf } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Motion page: the duration and the curve, drawn and played; the four moves an
	 * interface makes most, live, to replay; the values for CSS and other tools; what reduced
	 * motion looks like; and the logo in motion. The whole page can be slowed down, because the
	 * brand's speed is often too quick to see the curve at. A brand whose own site brings things in
	 * at a speed of its own shows that in a quiet row under the main two values.
	 */
	let { data }: PageProps = $props();

	const motion = $derived(lookOf(data.draft).motion);
	const decided = $derived(Boolean(data.draft?.chosen.motion));
	const ms = $derived(durationMs(motion.duration));

	const SPEEDS = [1, 4] as const;
	let speed = $state<(typeof SPEEDS)[number]>(1);
	// Only the duration is stretched; the curve stays the brand's.
	const played = $derived(ms === undefined || speed === 1 ? motion.duration : `${Math.round(ms * speed)}ms`);

	let reduced = $state(false);
	let systemReduced = $state<boolean | undefined>(undefined);
	onMount(() => {
		const query = matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => (systemReduced = query.matches);
		update();
		reduced = query.matches;
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});

	const team = useTeam();
	let replay = $state(0);
	const animated = $derived(data.exports.find((entry) => entry.file === 'logo-animated.svg'));

	const pill = (active: boolean) => [
		'h-7 rounded-md px-2.5 text-xs font-medium transition-colors',
		active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
	];
</script>

{#if data.draft}
	{@const draft = data.draft}
	<PageHeader
		eyebrow="Brand"
		title="Motion"
		lead={`How things move in ${draft.name}: one speed and one curve for everything, from a button to the logo.`}
	>
		{#snippet actions()}
			<div class="flex items-center gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Speed">
				{#each SPEEDS as value (value)}
					<button type="button" class={pill(speed === value)} aria-pressed={speed === value} onclick={() => (speed = value)}>
						{value === 1 ? 'Real speed' : `${value}× slower`}
					</button>
				{/each}
			</div>
		{/snippet}
	</PageHeader>

	<div style:--duration={played}>
		<Section id="speed" title="Speed and curve" note={decided ? undefined : 'Not decided yet: shown with the default until the motion is decided.'}>
			<div class="grid items-start gap-8 lg:grid-cols-[1fr_22rem] lg:gap-12">
				<div class="grid content-start gap-6">
					<div class="flex flex-wrap items-end gap-x-10 gap-y-5">
						<div>
							<p class="eyebrow text-muted-foreground">Duration</p>
							<CopyButton text={motion.duration} class="mt-1 block">
								{#snippet children(copied)}
									<span class="heading block text-6xl/none sm:text-7xl/none">{motion.duration}</span>
									<span class="mt-1 block text-xs text-muted-foreground">{copied ? 'Copied' : 'Click to copy'}</span>
								{/snippet}
							</CopyButton>
						</div>
						<div class="min-w-0">
							<p class="eyebrow text-muted-foreground">Easing</p>
							<CopyButton text={motion.easing} class="mt-1 block max-w-full">
								{#snippet children(copied)}
									<span class="block font-mono text-lg break-all">{motion.easing}</span>
									<span class="mt-1 block text-xs text-muted-foreground">{copied ? 'Copied' : 'Click to copy'}</span>
								{/snippet}
							</CopyButton>
						</div>
					</div>
					{#if motion.entrance}
						<div class="grid gap-2 border-t border-border pt-5">
							<p class="eyebrow text-muted-foreground">Entrances</p>
							<div class="flex flex-wrap items-baseline gap-x-6 gap-y-2">
								<CopyButton text={motion.entrance.duration}>
									<span class="heading text-2xl/none">{motion.entrance.duration}</span>
								</CopyButton>
								<CopyButton text={motion.entrance.easing} class="max-w-full">
									<span class="font-mono text-sm break-all">{motion.entrance.easing}</span>
								</CopyButton>
							</div>
							<p class="text-sm text-muted-foreground">{ENTRANCE_NOTE}</p>
						</div>
					{/if}
					<div class="grid gap-1.5 border-t border-border pt-5">
						<p class="font-medium">{motion.title}</p>
						<p class="text-muted-foreground">{motion.note}</p>
						{#if decided}<Origin {draft} area="motion" sources={data.sources} published={Boolean(data.published)} />{/if}
					</div>
					<ul class="grid gap-2 text-sm/6 text-muted-foreground">
						<li>Use the one duration for everything small: a colour, a button, a switch, a menu.</li>
						<li>Something large or far (a sheet, a page) may take up to twice as long, on the same curve.</li>
						<li>Leaving is as quick as arriving, or quicker. Nothing waits for an animation to finish.</li>
					</ul>
				</div>
				<MotionCurve {motion} {replay} />
			</div>
		</Section>

		<Section id="examples" title="Live examples" note="In the brand’s look, at the brand’s speed. Each plays once as the page opens; replay it as often as you like.">
			{#snippet actions()}
				<label class="flex items-center gap-2 text-sm">
					<input type="checkbox" class="size-4 accent-primary" bind:checked={reduced} />
					As reduced motion
				</label>
				<Button variant="outline" size="sm" onclick={() => (replay += 1)}><RotateCcw /> Replay all</Button>
			{/snippet}
			<MotionExamples {draft} mode={data.mode} duration={played} {reduced} {replay} />
		</Section>
	</div>

	<Section id="values" title="For other tools" note="The same speed and curve for code and for design and animation tools, each to copy.">
		<MotionSnippets {motion} />
	</Section>

	<Section id="reduced" title="Reduced motion" note="Some people get dizzy or distracted when things move. Their system says so, and the brand listens.">
		<div class="grid gap-6 lg:grid-cols-[2fr_3fr]">
			<div class="grid content-start gap-3 text-sm/6">
				<p>When a reader asks for less motion, nothing slides, grows or swings: things still change, but fade in place, at the same speed. The logo stands still. Turn on “As reduced motion” above the examples to see it.</p>
				<p class="text-muted-foreground">
					{#if systemReduced === true}
						Your device asks for reduced motion right now, so the examples above start that way.
					{:else if systemReduced === false}
						Your device does not ask for reduced motion right now.
					{/if}
				</p>
			</div>
			<CodeBlock label="CSS" note="Put this at the end of the stylesheet." text={REDUCED_CSS} />
		</div>
	</Section>

	<!-- The public sees the logo in motion once there is one; until then the section is the team's to-do. -->
	{#if (animated && !animated.unavailable) || team()}
		<Section id="logo" title="The logo in motion">
			<AnimatedLogo name={draft.name} logo={data.logo} {animated} />
		</Section>
	{/if}
{:else}
	<PageHeader eyebrow="Brand" title="Motion" lead="How things move in the brand: one speed and one curve for everything, from a button to the logo." />
	<Missing title="No brand has been started yet." view="start" tool="start_brand">This page fills in as the brand is decided.</Missing>
{/if}
