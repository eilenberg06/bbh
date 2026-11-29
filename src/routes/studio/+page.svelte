<script lang="ts">
	import { onMount } from 'svelte';
	import ChatPanel from '#lib/components/studio/ChatPanel.svelte';
	import FinishPanel from '#lib/components/studio/FinishPanel.svelte';
	import LogoPanel from '#lib/components/studio/LogoPanel.svelte';
	import ReviewPanel from '#lib/components/studio/ReviewPanel.svelte';
	import SourcesPanel from '#lib/components/studio/SourcesPanel.svelte';
	import StepPanel from '#lib/components/studio/StepPanel.svelte';
	import StrategyPanel from '#lib/components/studio/StrategyPanel.svelte';
	import StudioShell from '#lib/components/studio/StudioShell.svelte';
	import ValuesPanel from '#lib/components/studio/ValuesPanel.svelte';
	import { Studio } from '#lib/studio/client.svelte.ts';
	import type { PageProps } from './$types';

	/**
	 * The studio: our own guided way through the brand work. This page only puts the pieces
	 * together; each panel is a component of its own under `src/lib/components/studio/`, and all of
	 * them share the one `Studio` object.
	 */
	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	const studio = new Studio(data.state, data.view ?? undefined);

	onMount(() => {
		void studio.loadChat();
		return studio.listen();
	});
</script>

<StudioShell {studio}>
	{#snippet main()}
		{#if studio.view === 'collect'}
			<SourcesPanel {studio} />
		{:else if studio.view === 'review'}
			<ReviewPanel {studio} />
		{:else if studio.view === 'strategy'}
			<StrategyPanel {studio} />
		{:else if studio.view === 'values'}
			<ValuesPanel {studio} />
		{:else if studio.view === 'logo'}
			<LogoPanel {studio} />
		{:else if studio.view === 'finish'}
			<FinishPanel {studio} />
		{:else}
			<StepPanel {studio} step={studio.view} />
		{/if}
	{/snippet}
	{#snippet chat()}
		<ChatPanel {studio} />
	{/snippet}
</StudioShell>
