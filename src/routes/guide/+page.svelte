<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { brandSlug } from '#lib/at.ts';
	import AddSource from '#lib/components/guide/AddSource.svelte';
	import Adopt from '#lib/components/guide/Adopt.svelte';
	import AskText from '#lib/components/guide/AskText.svelte';
	import Done from '#lib/components/guide/Done.svelte';
	import FindingScreen from '#lib/components/guide/FindingScreen.svelte';
	import GuideShell from '#lib/components/guide/GuideShell.svelte';
	import LogoScreen from '#lib/components/guide/LogoScreen.svelte';
	import PickMany from '#lib/components/guide/PickMany.svelte';
	import PickOne from '#lib/components/guide/PickOne.svelte';
	import PickWords from '#lib/components/guide/PickWords.svelte';
	import Propose from '#lib/components/guide/Propose.svelte';
	import ShowRead from '#lib/components/guide/ShowRead.svelte';
	import SignOff from '#lib/components/guide/SignOff.svelte';
	import Wait from '#lib/components/guide/Wait.svelte';
	import Way from '#lib/components/guide/Way.svelte';
	import { Guide } from '#lib/components/guide/guide.svelte.ts';
	import { screenKey, screenTitle } from '#lib/components/guide/screens.ts';
	import { stepId, type GuideStep } from '#lib/guide.ts';
	import { Studio } from '#lib/studio/client.svelte.ts';
	import type { PageProps } from './$types';

	/**
	 * The guided route: the same brand work as the studio, with only ever one decision on the
	 * screen, its options provided and drawn. This page works out nothing itself: `guideStep` names
	 * the screen from the studio's state, a component per kind of screen draws it, and every act
	 * goes through the same `Studio` object and tools the studio uses. The studio stays beside it,
	 * one link away, on the same brand.
	 */
	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	const studio = new Studio(data.state);
	// svelte-ignore state_referenced_locally
	const guide = new Guide(studio, data.name);

	onMount(() => {
		guide.load(brandSlug());
		return studio.listen();
	});

	const step = $derived(guide.shown);
	/** On the Adopt screen, "add another source" shows the material again in its place. */
	const adding = $derived(guide.adding && step.kind === 'adopt');
	const key = $derived(`${screenKey(step)}${guide.lookingBack ? ':back' : ''}${adding ? ':adding' : ''}`);
	const wide = $derived(step.kind === 'pick-one' || step.kind === 'show-read');

	// The screen the work is at joins the trail for "Back".
	let first = true;
	$effect(() => {
		const id = stepId(guide.step);
		untrack(() => guide.arrive(id, first));
		first = false;
	});

	// A new screen starts at its top with the keyboard on its question. What was said about the
	// last screen does not follow into the next, except through a wait (a suggestion that failed).
	let before = '';
	$effect(() => {
		const now = key;
		const was = before;
		before = now;
		if (!was || was === now) return;
		untrack(() => {
			if (!was.startsWith('wait:') && !now.startsWith('wait:')) studio.error = null;
		});
		void tick().then(() => {
			if (scrollY > 0) scrollTo({ top: 0 });
			document.getElementById('guide-title')?.focus({ preventScroll: true });
		});
	});

	/**
	 * The step as one of its kinds, for a screen's props. A screen that is being taken away may read
	 * its props once more after the step has become another kind; it then gets the last step of its
	 * own kind instead of nothing.
	 */
	const last: Partial<Record<GuideStep['kind'], GuideStep>> = {};
	function as<K extends GuideStep['kind']>(kind: K): Extract<GuideStep, { kind: K }> {
		if (step.kind === kind) last[kind] = step;
		return last[kind] as Extract<GuideStep, { kind: K }>;
	}

	const name = $derived(studio.state.draft?.name ?? data.name);
</script>

<svelte:head>
	<title>{screenTitle(step)}{name ? ` · ${name}` : ''} · Guide</title>
</svelte:head>

<GuideShell {guide} {wide} screen={key}>
	{#snippet children(mode)}
		{#key key}
			{#if adding}
				<AddSource {guide} />
			{:else if step.kind === 'way'}
				<Way {guide} />
			{:else if step.kind === 'ask-text'}
				<AskText {guide} id={as('ask-text').id} />
			{:else if step.kind === 'pick-words'}
				<PickWords {guide} id={as('pick-words').id} />
			{:else if step.kind === 'pick-many'}
				<PickMany {guide} />
			{:else if step.kind === 'propose'}
				<Propose {guide} step={as('propose').step} />
			{:else if step.kind === 'pick-one'}
				<PickOne {guide} step={as('pick-one').step} options={as('pick-one').options} decided={as('pick-one').decided} {mode} />
			{:else if step.kind === 'add-source'}
				<AddSource {guide} />
			{:else if step.kind === 'wait'}
				<Wait {guide} what={as('wait').what} />
			{:else if step.kind === 'adopt'}
				<Adopt {guide} />
			{:else if step.kind === 'show-read'}
				<ShowRead {guide} {mode} />
			{:else if step.kind === 'confirm-reading'}
				<FindingScreen {guide} finding={as('confirm-reading').finding} reading />
			{:else if step.kind === 'finding'}
				<FindingScreen {guide} finding={as('finding').finding} />
			{:else if step.kind === 'logo'}
				<LogoScreen {guide} phase={as('logo').phase} />
			{:else if step.kind === 'sign-off'}
				<SignOff {guide} leftOpen={as('sign-off').leftOpen} />
			{:else}
				<Done {guide} />
			{/if}
		{/key}
	{/snippet}
</GuideShell>
