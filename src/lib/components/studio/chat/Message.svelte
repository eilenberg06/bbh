<script lang="ts">
	import type { View } from '#lib/studio.ts';
	import type { ShownMessage } from '#lib/studio.ts';
	import ConfirmCard from './ConfirmCard.svelte';
	import { blocks, ownWords, type Run } from './text.ts';
	import ToolLine from './ToolLine.svelte';
	import type { Known } from './tool-lines.ts';

	/**
	 * One message of the conversation. The person's words sit on the right; the assistant's reply on
	 * the left, with what it did first (one quiet line per tool call) and its words below, growing
	 * while they stream in, and last the calls that wait for the person's click. The words are model
	 * output, so they are written as text, never as HTML.
	 */
	let {
		message,
		known,
		writing = false,
		failed,
		locked = false,
		pending = () => false,
		onanswer = () => {},
		onsee
	}: {
		message: ShownMessage;
		known: Known;
		/** This is the reply being written right now. */
		writing?: boolean;
		/** Why this reply did not come through, if it did not. */
		failed?: string;
		/** A reply is being written, so the calls that wait cannot be answered yet. */
		locked?: boolean;
		/** Whether the answer to this call is on its way. */
		pending?: (id: string) => boolean;
		onanswer?: (id: string, yes: boolean) => void;
		/** Opens the panel where a call's result is. */
		onsee?: (view: View) => void;
	} = $props();
	const confirms = $derived(message.confirm ?? []);

	const parts = $derived(blocks(message.text));
	const tools = $derived(message.tools ?? []);
	const running = $derived(tools.some((tool) => tool.text === undefined));
	const time = $derived.by(() => {
		const at = new Date(message.at);
		return Number.isNaN(at.getTime()) ? '' : at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	});
</script>

{#snippet line(runs: Run[])}
	{#each runs as run, i (i)}
		{#if run.code}<code class="rounded-sm bg-muted px-1 font-mono text-[0.9em]">{run.text}</code>
		{:else if run.bold}<strong class="font-semibold">{run.text}</strong>
		{:else}{run.text}{/if}
	{/each}
{/snippet}

{#if message.role === 'user'}
	<li class="flex justify-end">
		<div class="grid max-w-[85%] justify-items-end gap-0.5">
			<p class="sr-only">You{time ? ` at ${time}` : ''}:</p>
			<p class="rounded-lg bg-primary px-3 py-2 text-sm break-words whitespace-pre-wrap text-primary-foreground">
				{ownWords(message.text)}
			</p>
		</div>
	</li>
{:else}
	<li class="grid min-w-0 gap-1.5 pe-6" aria-busy={writing}>
		<p class="sr-only">The assistant{time ? ` at ${time}` : ''}:</p>
		{#if tools.length}
			<ul class="grid gap-1" aria-label="What the assistant did">
				{#each tools as tool, i (i)}
					<ToolLine {tool} {known} {onsee} />
				{/each}
			</ul>
		{/if}
		{#if parts.length}
			<div class="grid gap-2 text-sm break-words">
				{#each parts as part, i (i)}
					{#if part.kind === 'paragraph'}
						<p class="whitespace-pre-line">{@render line(part.runs)}</p>
					{:else if part.ordered}
						<ol class="grid list-decimal gap-1 ps-5">
							{#each part.items as item, j (j)}<li>{@render line(item)}</li>{/each}
						</ol>
					{:else}
						<ul class="grid list-disc gap-1 ps-5">
							{#each part.items as item, j (j)}<li>{@render line(item)}</li>{/each}
						</ul>
					{/if}
				{/each}
			</div>
		{/if}
		{#if confirms.length}
			<ul class="grid gap-2" aria-label="Waiting for your go-ahead">
				{#each confirms as confirm (confirm.id)}
					<ConfirmCard {confirm} {known} {locked} pending={pending(confirm.id)} onanswer={(yes) => onanswer(confirm.id, yes)} />
				{/each}
			</ul>
		{/if}
		{#if writing && !parts.length && !running}
			<p class="flex items-center gap-1 text-sm text-muted-foreground" role="status">
				Thinking<span class="motion-safe:animate-pulse" aria-hidden="true">…</span>
			</p>
		{/if}
		{#if failed}
			<p class="rounded-md bg-destructive/10 px-2 py-1 text-xs text-destructive" role="alert">
				{parts.length || tools.length ? 'The reply broke off: ' : 'No reply: '}{failed}
			</p>
		{:else if !writing && !parts.length && !tools.length && !confirms.length}
			<p class="text-sm text-muted-foreground">No reply.</p>
		{/if}
	</li>
{/if}
