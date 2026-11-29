<script lang="ts">
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import Film from '@lucide/svelte/icons/film';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { onMount } from 'svelte';
	import { at } from '#lib/at.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import type { BoardLogo } from '#lib/studio.ts';
	import type { Look } from '#lib/theme.ts';
	import { elapsed, nextLabel, versioned } from './describe.ts';
	import { work } from './work.svelte.ts';

	/**
	 * The animation of one drawn logo, in the order the voice page has it: options A to C on screen
	 * (from the agent), the person picks some or adds their own (the next letter), all picked are
	 * built at once, the built ones play side by side, one can be changed ("slower") on top of what
	 * it is, and one is approved as final. Building takes a model; a build that fails says why.
	 */
	let { studio, logo, look }: { studio: Studio; logo: BoardLogo; look: Look } = $props();

	let picked = $state<string[]>([]);
	let own = $state<{ label: string; motion: string }[]>([]);
	let ownMotion = $state('');
	let changes = $state<Record<string, string>>({});
	let playing = $state(true);

	onMount(() => {
		// Someone who asked for less motion sees the still logo until they press play.
		if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) playing = false;
	});

	const builtLabels = $derived(new Set(logo.animations.map((animation) => animation.label)));
	const choosable = $derived(logo.animationIdeas.filter((idea) => !builtLabels.has(idea.label)));
	const toBuild = $derived([
		...logo.animationIdeas.filter((idea) => picked.includes(idea.label) && !builtLabels.has(idea.label)),
		...own
	]);
	const approvedLabel = $derived(logo.animations.find((animation) => animation.approved)?.label);
	const still = $derived(logo.url ? at(logo.url) : '');

	function toggle(label: string) {
		picked = picked.includes(label) ? picked.filter((entry) => entry !== label) : [...picked, label];
	}

	function addOwn(event: SubmitEvent) {
		event.preventDefault();
		const motion = ownMotion.trim();
		if (!motion) return;
		// The letter must be free on the board and among the own options not built yet.
		const label = nextLabel({
			animationIdeas: [...logo.animationIdeas, ...own.map((entry) => ({ ...entry, pitch: '' }))],
			animations: logo.animations
		});
		own = [...own, { label, motion }];
		ownMotion = '';
	}

	async function buildPicked() {
		const options = toBuild.map(({ label, motion }) => ({ label, motion, rebuild: false }));
		picked = [];
		own = [];
		await work.build(studio, logo.n, options);
	}

	async function change(label: string) {
		const motion = changes[label]?.trim();
		if (!motion) return;
		changes = { ...changes, [label]: '' };
		await work.build(studio, logo.n, [{ label, motion, rebuild: true }]);
	}
</script>

<section class="grid min-w-0 gap-4" aria-label="Animation of logo {logo.n}">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h4 class="flex items-center gap-2 text-sm font-medium"><Film class="size-4 text-muted-foreground" aria-hidden="true" />Animation</h4>
		{#if logo.animations.some((animation) => animation.built)}
			<Button variant="ghost" size="sm" onclick={() => (playing = !playing)} aria-pressed={playing}>
				{#if playing}<Pause />Show still{:else}<Play />Play{/if}
			</Button>
		{/if}
	</div>

	{#if !studio.state.agent}
		<p class="text-xs text-muted-foreground">
			Animation options come from the studio’s agent, and a model builds them. This server has no model connected, so a
			build will most likely fail; it says why if it does.
		</p>
	{/if}

	<div class="grid gap-3">
		{#if choosable.length}
			<p class="text-xs text-muted-foreground">Pick the options to build. All picked are built at once.</p>
			<ul class="grid grid-cols-1 gap-2 sm:grid-cols-3">
				{#each choosable as idea (idea.label)}
					<li>
						<label
							class={[
								'flex h-full cursor-pointer gap-2 rounded-lg border-(length:--border-width) p-3 text-sm transition-colors',
								picked.includes(idea.label) ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'
							]}
						>
							<input
								type="checkbox"
								class="mt-0.5 size-4 shrink-0 accent-primary"
								checked={picked.includes(idea.label)}
								onchange={() => toggle(idea.label)}
							/>
							<span class="min-w-0">
								<span class="font-medium">{idea.label}. {idea.motion}</span>
								{#if idea.pitch}<span class="block text-xs text-muted-foreground">{idea.pitch}</span>{/if}
							</span>
						</label>
					</li>
				{/each}
			</ul>
		{:else if logo.animationIdeas.length === 0 && logo.animations.length === 0}
			<p class="text-xs text-muted-foreground">
				{studio.state.agent
					? 'No options yet. Ask the agent for three animation ideas, or describe a motion of your own.'
					: 'Describe a motion of your own, in a few words.'}
			</p>
		{/if}

		{#if own.length}
			<ul class="flex flex-wrap gap-2">
				{#each own as option (option.label)}
					<li class="inline-flex items-center gap-1 rounded-full border-(length:--border-width) border-border py-0.5 ps-3 pe-1 text-sm">
						{option.label}. {option.motion}
						<Button
							variant="ghost"
							size="icon-sm"
							class="size-6"
							aria-label="Remove option {option.label}"
							onclick={() => (own = own.filter((entry) => entry.label !== option.label))}><X /></Button
						>
					</li>
				{/each}
			</ul>
		{/if}

		<form class="flex flex-wrap gap-2" onsubmit={addOwn}>
			<label for="own-motion-{logo.n}" class="sr-only">A motion of your own for logo {logo.n}</label>
			<Input id="own-motion-{logo.n}" bind:value={ownMotion} class="min-w-0 flex-1 basis-56" placeholder="the steam rises slowly" />
			<Button type="submit" variant="outline" disabled={!ownMotion.trim()}><Plus />Add option</Button>
		</form>

		<div>
			<Button onclick={buildPicked} disabled={!toBuild.length} class="max-sm:w-full">
				{toBuild.length
					? `Build ${toBuild.map((option) => option.label).join(', ')}`
					: 'Pick or add an option to build'}
			</Button>
		</div>
	</div>

	{#if logo.animations.length}
		<ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
			{#each logo.animations as animation (animation.label)}
				{@const build = work.buildOf(logo.n, animation.label)}
				{@const failed = work.buildFailed(logo.n, animation.label)}
				<li
					class={[
						'grid min-w-0 content-start gap-3 rounded-lg border-(length:--border-width) bg-card p-3 text-card-foreground',
						animation.approved ? 'border-primary' : 'border-border'
					]}
					aria-busy={Boolean(build)}
				>
					<Theme {look} mode="light">
						<div class="relative grid aspect-[4/3] place-items-center rounded-md border-(length:--border-width) border-border bg-background p-4">
							{#if animation.url}
								<img
									src={playing ? versioned(at(animation.url), animation.motion) : still}
									alt="Logo {logo.n}, option {animation.label}: {animation.motion}"
									class="max-h-full max-w-full object-contain"
								/>
							{:else if !build}
								<p class="text-center text-xs text-muted-foreground">Not built</p>
							{/if}
							{#if build}
								<div class="absolute inset-0 grid place-items-center rounded-md bg-background/80" role="status">
									<span class="flex items-center gap-2 text-xs text-muted-foreground">
										<LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
										{build.rebuild ? 'Changing' : 'Building'} · {elapsed((work.now - build.since) / 1000)}
									</span>
								</div>
							{/if}
						</div>
					</Theme>
					<div class="flex items-start justify-between gap-2">
						<p class="min-w-0 text-sm break-words"><span class="font-medium">{animation.label}.</span> {animation.motion}</p>
						{#if animation.approved}
							<span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
								<BadgeCheck class="size-3" aria-hidden="true" />Final
							</span>
						{/if}
					</div>
					{#if failed}
						<p class="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
							{animation.built ? 'The change failed; the version before it stays.' : 'It could not be built.'}
							{failed}
						</p>
					{:else if !animation.built && !build}
						<p class="text-xs text-muted-foreground">It may still be being built elsewhere, or it failed. Build it again to try.</p>
					{/if}
					{#if animation.built}
						<div class="flex flex-wrap gap-2">
							{#if !animation.approved}
								<Button
									size="sm"
									variant={approvedLabel ? 'outline' : 'default'}
									disabled={Boolean(build) || studio.isBusy('approve_animation')}
									onclick={() => studio.act('approve_animation', { logo: logo.n, label: animation.label })}
									>Approve {animation.label}</Button
								>
							{/if}
						</div>
						<form
							class="flex gap-2"
							onsubmit={(event) => {
								event.preventDefault();
								void change(animation.label);
							}}
						>
							<label for="change-{logo.n}-{animation.label}" class="sr-only">Change option {animation.label}</label>
							<Input
								id="change-{logo.n}-{animation.label}"
								class="h-8 min-w-0 flex-1 text-sm"
								placeholder="slower"
								value={changes[animation.label] ?? ''}
								oninput={(event) => (changes = { ...changes, [animation.label]: event.currentTarget.value })}
							/>
							<Button type="submit" size="sm" variant="outline" disabled={Boolean(build) || !changes[animation.label]?.trim()}
								>Change</Button
							>
						</form>
					{:else if !build}
						<Button
							size="sm"
							variant="outline"
							onclick={() => work.build(studio, logo.n, [{ label: animation.label, motion: animation.motion, rebuild: false }])}
							>Build again</Button
						>
					{/if}
				</li>
			{/each}
		</ul>
		{#if approvedLabel}
			<p class="text-xs text-muted-foreground">
				Option {approvedLabel} is final. It is exported as the animated logo once this is the brand’s logo.
			</p>
		{/if}
	{/if}
</section>
