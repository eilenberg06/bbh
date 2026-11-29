<script lang="ts">
	import AddSources from './sources/AddSources.svelte';
	import AdoptCard from './sources/AdoptCard.svelte';
	import SourceList from './sources/SourceList.svelte';
	import BrandPicture from './shell/BrandPicture.svelte';
	import FontStatus from '#lib/components/brand/FontStatus.svelte';
	import type { Studio } from '#lib/studio/client.svelte.ts';

	/**
	 * The studio's Collect panel: bring the brand's material (the same ways as on `/start`), watch it
	 * being read, and adopt what was read into the brand. Everything goes through the `studio`
	 * object; the list updates by itself as sources finish reading. The two columns go by the panel's
	 * own width, not the window's: with the conversation open beside it, a wide window still leaves
	 * the panel too narrow for a list column of its own. Above it, one of the brand's own pictures
	 * once there is one, and the heading names the brand once it has a name.
	 */
	let { studio }: { studio: Studio } = $props();

	const hasSources = $derived(studio.state.sources.length > 0);
	const draft = $derived(studio.state.draft);
</script>

<div class="@container grid min-w-0 grid-cols-1 gap-6">
	<BrandPicture {studio} />
	<header class="grid gap-1">
		<h2 class="heading text-2xl sm:text-3xl">
			{#if draft?.name.trim()}What <span lang={draft.language}>{draft.name}</span> already has{:else}What the brand already has{/if}
		</h2>
		<p class="max-w-2xl text-sm text-muted-foreground">
			Add everything that shows how the brand looks and speaks today. Each source is read on its own; when something is
			read, adopt it, and the studio turns it into decisions you can check.
		</p>
	</header>

	{#if hasSources}
		<AdoptCard {studio} />
		<FontStatus state={studio.state} upload="#panel-files-label" />
	{/if}

	<div class="grid grid-cols-1 items-start gap-6 @4xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
		<section class="grid min-w-0 grid-cols-1 gap-3 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground" aria-labelledby="add-heading">
			<h3 id="add-heading" class="eyebrow text-muted-foreground">Add</h3>
			<AddSources {studio} idPrefix="panel" />
		</section>
		<SourceList {studio} limit={12} />
	</div>
</div>
