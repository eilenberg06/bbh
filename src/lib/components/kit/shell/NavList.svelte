<script lang="ts">
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import type { Mode } from '#lib/components/brand/kit.ts';
	import { KIT_GROUPS, KIT_PAGES } from '#lib/kit.ts';
	import { isCurrent, pageHref } from './nav.ts';

	/**
	 * The kit's table of contents as links, grouped as `KIT_PAGES` says, the open page marked. The
	 * same list is the sidebar on wide screens and the sheet on phones.
	 */
	let { mode, own = 'light' }: { mode: Mode; /** The brand's own mode, which links leave out of the address. */ own?: Mode } = $props();

	const overview = KIT_PAGES.find((entry) => entry.group === '');
	const groups = KIT_GROUPS.map((group) => ({ group, entries: KIT_PAGES.filter((entry) => entry.group === group) }));
</script>

{#snippet link(path: string, title: string)}
	{@const current = isCurrent(page.url.pathname, at(path))}
	<a
		href={pageHref(at(path), mode, own)}
		aria-current={current ? 'page' : undefined}
		class={[
			'flex items-center rounded-md px-2.5 py-1.5 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
			current ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
		]}>{title}</a
	>
{/snippet}

<div class="grid gap-6">
	{#if overview}
		<ul class="grid gap-0.5"><li>{@render link(overview.path, overview.title)}</li></ul>
	{/if}
	{#each groups as { group, entries } (group)}
		<div class="grid gap-1.5">
			<p class="eyebrow px-2.5 text-muted-foreground" aria-hidden="true">{group}</p>
			<ul class="grid gap-0.5" aria-label={group}>
				{#each entries as entry (entry.id)}
					<li>{@render link(entry.path, entry.title)}</li>
				{/each}
			</ul>
		</div>
	{/each}
</div>
