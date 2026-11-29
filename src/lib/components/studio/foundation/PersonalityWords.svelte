<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { addWords, splitWords } from './foundation.ts';

	/**
	 * The personality as words: each a small chip that can be removed, and a field that adds what is
	 * typed when Enter or a comma is pressed (several at once, separated by commas). Ctrl+Enter
	 * saves, including a word that is still in the field.
	 */
	let {
		words,
		set,
		save,
		id,
		describedby
	}: { words: string[]; set: (words: string[]) => void; save: () => void; id: string; describedby: string } = $props();

	let typing = $state('');

	function take(): boolean {
		const more = splitWords(typing);
		typing = '';
		if (!more.length) return false;
		set(addWords(words, more));
		return true;
	}

	function keys(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
		if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			take();
			// The section reads the words on the next tick, after `set` has landed.
			queueMicrotask(save);
		} else if (event.key === 'Enter' || event.key === ',') {
			event.preventDefault();
			take();
		} else if (event.key === 'Backspace' && !typing && words.length) {
			set(words.slice(0, -1));
		}
	}

	const count = $derived(words.filter((word) => word.trim()).length);
</script>

<div class="grid gap-2">
	{#if words.length}
		<ul class="flex flex-wrap gap-1.5" aria-label="Personality words">
			{#each words as word, i (word + i)}
				<li class="inline-flex items-center gap-0.5 rounded-full border-(length:--border-width) border-border bg-secondary py-0.5 ps-3 pe-0.5 text-sm text-secondary-foreground">
					{word}
					<Button
						variant="ghost"
						size="icon-sm"
						class="size-6 rounded-full"
						aria-label="Remove {word}"
						onclick={() => set(words.filter((_, at) => at !== i))}
					>
						<X class="size-3.5" />
					</Button>
				</li>
			{/each}
		</ul>
	{/if}
	<Input
		{id}
		bind:value={typing}
		onkeydown={keys}
		onblur={take}
		aria-describedby="{describedby} {id}-count"
		autocomplete="off"
		enterkeyhint="done"
	/>
	<p id="{id}-count" class="text-xs text-muted-foreground">
		{#if count === 0}
			Type a word and press Enter; several at once with commas.
		{:else if count < 3}
			{count} so far: three to five give the voice and the look something to follow.
		{:else if count > 5}
			{count} words: more than five pull in too many directions.
		{:else}
			{count} words.
		{/if}
	</p>
</div>
