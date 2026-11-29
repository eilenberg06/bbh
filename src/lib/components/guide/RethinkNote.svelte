<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Rethink } from './rethink.svelte.ts';

	/**
	 * What came back from the assistant under a "none of these" field: its one-line answer when it
	 * put nothing new on the table, a sentence when it failed, and any act it asked the person to
	 * confirm, with "Do it" and "No" (the chat's own confirmation, answered the same way).
	 */
	let { rethink, busy = false }: { rethink: Rethink; busy?: boolean } = $props();
	let answering = $state<string | null>(null);
</script>

{#if rethink.problem}
	<p class="text-sm text-destructive" role="alert">{rethink.problem}</p>
{:else if rethink.reply}
	<p class="flex gap-2 text-sm text-muted-foreground" role="status">
		<MessageCircle class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span class="min-w-0 break-words">{rethink.reply}</span>
	</p>
{/if}
{#each rethink.cards as card (card.id)}
	<div class="flex flex-wrap items-center gap-3 rounded-lg border-(length:--border-width) border-border bg-card p-3 text-sm text-card-foreground" role="group" aria-label="The assistant asks">
		<p class="min-w-0 flex-1 basis-60 break-words">{card.sentence}</p>
		<div class="flex gap-2">
			<Button
				size="sm"
				disabled={busy || answering !== null}
				onclick={async () => {
					answering = card.id;
					await rethink.answer(card, true);
					answering = null;
				}}
			>
				{#if answering === card.id}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<Check aria-hidden="true" />{/if}Do it
			</Button>
			<Button size="sm" variant="ghost" disabled={busy || answering !== null} onclick={() => rethink.answer(card, false)}>No</Button>
		</div>
	</div>
{/each}
