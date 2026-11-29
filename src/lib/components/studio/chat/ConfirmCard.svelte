<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Confirmation } from '#lib/studio.ts';
	import { answeredLine, type Known } from './tool-lines.ts';

	/**
	 * A call the assistant may not make on its own (publishing, removing, choosing for the person;
	 * the list is in `server/studio/confirm.ts`): what it will do in one sentence, with "Do it" and
	 * "No". Only the person's click runs it. Once answered, the card says what came of it.
	 */
	let {
		confirm,
		known = {},
		locked,
		pending,
		onanswer
	}: {
		confirm: Confirmation;
		/** Names of sources and findings, for the line that says what came of it. */
		known?: Known;
		/** A reply is being written; answers wait until it is done. */
		locked: boolean;
		/** This answer is on its way. */
		pending: boolean;
		onanswer: (yes: boolean) => void;
	} = $props();

	// Said from the tool and its input, never from the tool's reply (which is written for the model).
	const outcome = $derived(answeredLine(confirm, known));
</script>

<li class="grid gap-2 rounded-lg border-(length:--border-width) border-border bg-background p-3 text-sm">
	<p class="eyebrow text-muted-foreground">{confirm.state === 'waiting' ? 'Needs your go-ahead' : confirm.state === 'superseded' ? 'No longer open' : 'You answered'}</p>
	<p class="break-words">{confirm.sentence}</p>
	{#if confirm.state === 'waiting'}
		<div class="flex flex-wrap items-center gap-2">
			<Button size="sm" disabled={locked || pending} onclick={() => onanswer(true)}>
				{#if pending}<LoaderCircle class="motion-safe:animate-spin" />{/if}Do it
			</Button>
			<Button variant="outline" size="sm" disabled={locked || pending} onclick={() => onanswer(false)}>No</Button>
			{#if locked}<span class="text-xs text-muted-foreground">Once the reply is done.</span>{/if}
		</div>
	{:else if confirm.state === 'superseded'}
		<p class="text-xs text-muted-foreground">{outcome}</p>
	{:else if confirm.state === 'declined'}
		<p class="flex items-center gap-1.5 text-xs text-muted-foreground"><X class="size-3.5" aria-hidden="true" />{outcome}</p>
	{:else if confirm.state === 'done'}
		<p class="flex items-start gap-1.5 text-xs text-muted-foreground">
			<Check class="mt-px size-3.5 shrink-0 text-primary" aria-hidden="true" /><span class="min-w-0 break-words">{outcome}</span>
		</p>
	{:else}
		<p class="flex items-start gap-1.5 text-xs text-destructive" role="alert">
			<CircleAlert class="mt-px size-3.5 shrink-0" aria-hidden="true" /><span class="min-w-0 break-words">{outcome}</span>
		</p>
	{/if}
</li>
