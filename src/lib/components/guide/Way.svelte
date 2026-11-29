<script lang="ts">
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Store from '@lucide/svelte/icons/store';
	import ChoiceTile from './ChoiceTile.svelte';
	import type { Guide } from './guide.svelte.ts';
	import { beat } from './motion.ts';
	import Question from './Question.svelte';

	/**
	 * The first question, before anything exists: is there a brand already, or an idea? Two large
	 * tiles, each a sketch of where it starts; a tap answers (after a short beat, so the mark is
	 * seen). The answer is only remembered by the page, until a source or a brand says it.
	 */
	let { guide }: { guide: Guide } = $props();

	const WAYS = [
		{ way: 'brand', icon: Store, title: 'There is a brand', line: 'We read its website, guidelines and files; you check what was read.' },
		{ way: 'idea', icon: Lightbulb, title: 'There is an idea', line: 'You say what it is; every step after comes with three options.' }
	] as const;

	let chosen = $state<'brand' | 'idea' | null>(null);
	async function go(way: 'brand' | 'idea') {
		if (chosen) return;
		chosen = way;
		await beat();
		guide.setWay(way);
	}
</script>

<div class="grid gap-6">
	<Question title="Is there a brand already, or an idea?" why="Either way you leave with a complete design system." />
	<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
		{#each WAYS as entry, i (entry.way)}
			<div class="grid" data-rise style:--rise={i + 1}>
				<ChoiceTile kind="button" icon={entry.icon} title={entry.title} line={entry.line} selected={chosen === entry.way} quiet={chosen !== null && chosen !== entry.way} onclick={() => go(entry.way)}>
					{#snippet visual()}
						<span class="grid h-40 place-items-center bg-muted/60 sm:h-52" aria-hidden="true">
							{#if entry.way === 'brand'}
								<!-- A website and its files, read. -->
								<span class="grid w-3/5 gap-2 rounded-lg border-(length:--border-width) border-border bg-background p-3 shadow-md">
									<span class="flex gap-1"><span class="size-1.5 rounded-full bg-muted-foreground/50"></span><span class="size-1.5 rounded-full bg-muted-foreground/50"></span><span class="size-1.5 rounded-full bg-muted-foreground/50"></span></span>
									<span class="h-3 w-3/4 rounded-full bg-primary"></span>
									<span class="h-2 w-full rounded-full bg-muted"></span>
									<span class="h-2 w-5/6 rounded-full bg-muted"></span>
									<span class="mt-1 flex gap-1.5"><span class="h-5 w-12 rounded-md bg-primary"></span><span class="h-5 w-8 rounded-md border border-border"></span></span>
								</span>
							{:else}
								<!-- A blank page and three options for it. -->
								<span class="grid w-3/5 gap-3">
									<span class="flex items-center justify-center rounded-lg border-2 border-dashed border-border bg-background py-4">
										<Lightbulb class="size-8 text-primary" />
									</span>
									<span class="grid grid-cols-3 gap-2">
										{#each ['A', 'B', 'C'] as letter (letter)}
											<span class="grid h-9 place-items-center rounded-md border border-border bg-card text-xs font-semibold text-muted-foreground shadow-xs">{letter}</span>
										{/each}
									</span>
								</span>
							{/if}
						</span>
					{/snippet}
				</ChoiceTile>
			</div>
		{/each}
	</div>
</div>
