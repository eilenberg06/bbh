<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Inbox from '@lucide/svelte/icons/inbox';
	import Search from '@lucide/svelte/icons/search';
	import SearchX from '@lucide/svelte/icons/search-x';
	import { tick } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { cn } from '#lib/utils.ts';
	import { tag, type BlockContent, type Level } from './content.ts';

	/**
	 * What a screen shows when it has nothing to show, in two kinds: `start`, a list that is empty
	 * because nothing was made yet (what goes here, and the action that fills it), and `search`, a
	 * real search form whose every search finds nothing (what was looked for, and a way back).
	 */
	let { content, kind = 'start', level = 2, class: className }: { content: BlockContent; kind?: 'start' | 'search'; level?: Level; class?: string } = $props();
	const uid = $props.id();

	/** "Borrow properly" becomes "borrow properly", for the middle of a sentence. */
	const action = $derived(content.action.charAt(0).toLowerCase() + content.action.slice(1));

	let query = $state('');
	let searched = $state('');
	let field = $state<HTMLInputElement | null>(null);

	function search(event: SubmitEvent) {
		event.preventDefault();
		searched = query.trim();
	}

	async function clear() {
		query = '';
		searched = '';
		await tick();
		field?.focus();
	}
</script>

{#snippet icon(Icon: typeof Inbox)}
	<span class="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5" aria-hidden="true"><Icon /></span>
{/snippet}

<section class={cn('@container bg-background text-foreground', className)}>
	{#if kind === 'start'}
		<div class="m-5 grid justify-items-center gap-4 rounded-xl border-(length:--border-width) border-dashed border-border px-6 py-14 text-center @2xl:m-8">
			{@render icon(Inbox)}
			<div class="grid max-w-sm gap-2">
				<svelte:element this={tag(level)} class="heading text-xl/tight">Nothing here yet</svelte:element>
				<p class="text-sm text-pretty text-muted-foreground">Once you {action}, it shows up here.</p>
			</div>
			<div class="flex flex-wrap justify-center gap-2 pt-1">
				<Button>{content.action}<ArrowRight aria-hidden="true" /></Button>
				<Button variant="ghost">How it works</Button>
			</div>
		</div>
	{:else}
		<div class="grid gap-6 p-5 @2xl:p-8">
			<form role="search" class="flex gap-2" onsubmit={search}>
				<Label for="{uid}-q" class="sr-only">Search {content.name}</Label>
				<div class="relative min-w-0 flex-1">
					<Search aria-hidden="true" class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input id="{uid}-q" type="search" bind:ref={field} bind:value={query} placeholder="Search {content.name}" class="ps-9" />
				</div>
				<Button type="submit" variant="secondary" class="shrink-0">Search</Button>
			</form>
			<div class="grid justify-items-center gap-4 py-8 text-center" aria-live="polite">
				{#if searched}
					{@render icon(SearchX)}
					<div class="grid max-w-sm gap-2">
						<svelte:element this={tag(level)} class="heading text-xl/tight">Nothing matches “{searched}”</svelte:element>
						<p class="text-sm text-pretty text-muted-foreground">Try fewer words or another spelling. On the kit, every search comes back empty.</p>
					</div>
					<Button variant="outline" onclick={clear}>Clear the search</Button>
				{:else}
					{@render icon(Search)}
					<p class="max-w-sm text-sm text-pretty text-muted-foreground">Search for anything to see what an empty result looks like.</p>
				{/if}
			</div>
		</div>
	{/if}
</section>
