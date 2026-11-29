<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import Composer from './chat/Composer.svelte';
	import Message from './chat/Message.svelte';
	import NoAgent from './chat/NoAgent.svelte';
	import { Speech } from './chat/speech.svelte.ts';
	import { suggestions, writesEnglish } from './chat/suggest.ts';
	import { spoken } from './chat/text.ts';
	import { toolLine, viewOfReply } from './chat/tool-lines.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import type { View } from '#lib/studio.ts';

	/**
	 * The conversation with the studio's assistant, beside the panels. The reply streams in as it is
	 * written, with what the assistant does shown as quiet lines in the person's words; suggested
	 * replies offer the likely next thing to say for where the brand stands and the panel that is
	 * open; the person writes or speaks (Gradium, hands-free and half-duplex like the voice page).
	 * Without a model key on the server it says so, and that everything also works by clicking.
	 * Everything goes through `studio`: `messages`, `send`, `clearChat`.
	 */
	let { studio }: { studio: Studio } = $props();

	let draft = $state('');
	let scroller = $state<HTMLElement>();
	let composer = $state<ReturnType<typeof Composer>>();
	/** Follow the reply down while the person is at the bottom; leave them be when they scrolled up. */
	let follow = true;
	/** Replies that did not come through, by their place in `studio.messages`, with the reason. */
	let failures = $state<Record<number, string>>({});
	let confirmForget = $state(false);

	const agent = $derived(studio.state.agent);
	const writing = $derived(studio.isBusy('chat'));
	const messages = $derived(studio.messages);
	const known = $derived({ sources: studio.state.sources, findings: studio.state.findings });
	const name = $derived(studio.state.draft?.name);

	/** One turn: the person's words go to the assistant; resolves with what to say back if speaking is on. */
	async function talk(text: string, fromSpeech: boolean): Promise<string> {
		const at = studio.messages.length;
		follow = true;
		await studio.send(text, fromSpeech ? { spoken: true } : {});
		if (studio.messages.length <= at) return '';
		const reply = studio.messages[at + 1];
		if (reply) showResult(viewOfReply(reply.tools));
		if (studio.error) {
			failures[at + 1] = studio.error;
			// The words are not lost: they go back into the box to send again.
			if (!draft.trim()) draft = text;
			return '';
		}
		if (!reply) return '';
		const said = spoken(reply.text);
		if (said) return said;
		// A reply that only acted: say what it did last.
		const last = reply.tools?.at(-1);
		return last ? `${toolLine(last, known).text}.` : '';
	}

	/** The person's answer to a card; the assistant's reply that follows may put something on screen too. */
	async function answer(id: string, yes: boolean) {
		const at = studio.messages.length;
		follow = true;
		await studio.answer(id, yes);
		const reply = studio.messages[at];
		if (reply?.role === 'assistant') showResult(viewOfReply(reply.tools));
	}

	let section = $state<HTMLElement>();

	/**
	 * After a turn that put something on screen (options, logo ideas, pictures, the review), the
	 * studio goes there, so the person does not have to find the step. Not while they are typing in
	 * a field of the panel that is open: that would take their words away from under them.
	 */
	function showResult(view: View | undefined) {
		if (!view || view === studio.view) return;
		const active = document.activeElement;
		const typing = active instanceof HTMLElement && active.matches('input, textarea, select, [contenteditable]') && !section?.contains(active);
		if (!typing) studio.go(view);
	}

	const speech = new Speech(talk);
	onDestroy(() => speech.stop());
	/** One turn at a time: also while a spoken reply is still being said. */
	const busy = $derived(writing || speech.status === 'thinking' || speech.status === 'speaking');
	const offered = $derived(agent && !busy && writesEnglish(messages) ? suggestions(studio.state, studio.view) : []);

	function send(text: string) {
		if (busy) return;
		void speech.typed(text);
		composer?.focus();
	}

	async function forget() {
		confirmForget = false;
		await studio.clearChat();
		failures = {};
		composer?.focus();
	}

	function scrolled() {
		if (!scroller) return;
		follow = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48;
	}

	// Keep the newest words in view while the reply grows.
	$effect(() => {
		const last = messages.at(-1);
		void [messages.length, last?.text.length, last?.tools?.length, writing];
		if (!follow) return;
		void tick().then(() => scroller?.scrollTo({ top: scroller.scrollHeight }));
	});
</script>

<section
	bind:this={section}
	class="flex h-full max-h-[calc(100dvh-2rem)] min-h-96 min-w-0 flex-col bg-card text-card-foreground"
	aria-labelledby="chat-heading"
>
	<!-- The dock of the studio's frame already heads this column "Conversation": no visible title and
	     no bordered bar of its own here, only the heading for screen readers and "Start over". -->
	<header class={['flex items-center gap-2 px-4', messages.length && agent ? 'pt-2' : 'sr-only']}>
		<h2 id="chat-heading" class="sr-only">The assistant</h2>
		<span class="flex-1"></span>
		{#if messages.length && agent}
			{#if confirmForget}
				<Button variant="ghost" size="sm" onclick={() => (confirmForget = false)}>Keep it</Button>
				<Button variant="outline" size="sm" disabled={writing} onclick={forget}>Forget</Button>
			{:else}
				<Button
					variant="ghost"
					size="sm"
					class="text-muted-foreground"
					disabled={writing}
					title="Forget the conversation. The brand stays as it is."
					onclick={() => (confirmForget = true)}>Start over</Button
				>
			{/if}
		{/if}
	</header>
	{#if confirmForget}
		<p class="border-b border-border bg-muted/50 px-4 py-2 text-xs text-muted-foreground" role="status">
			Forget this conversation? The brand and every decision stay as they are.
		</p>
	{/if}

	<div bind:this={scroller} onscroll={scrolled} class="min-h-0 flex-1 overflow-y-auto px-4 py-4">
		{#if !agent}
			<NoAgent />
		{/if}
		{#if !messages.length && agent}
			<div class="grid gap-2 text-sm">
				<p class="heading text-lg">{name ? `Working on ${name}` : 'Where shall we start?'}</p>
				<p class="text-muted-foreground">
					Tell the assistant what you have and what you want, or ask about anything on screen. It can do everything the
					panels do, and you see each thing it does here.
				</p>
			</div>
		{/if}
		<!-- Always in the page, so the first reply is announced too. New messages are announced, not every
		     streamed word: the message being written is aria-busy until it is done. -->
		<ol class={['grid gap-4', !agent && messages.length && 'mt-4']} role="log" aria-label="Messages" aria-live="polite" aria-relevant="additions">
			{#each messages as message, i (i)}
				<Message
					{message}
					{known}
					writing={writing && i === messages.length - 1 && message.role === 'assistant'}
					failed={failures[i] ?? message.failed}
					locked={busy}
					pending={(id) => studio.isBusy(`confirm:${id}`)}
					onanswer={(id, yes) => void answer(id, yes)}
					onsee={(view) => studio.go(view)}
				/>
			{/each}
		</ol>
	</div>

	{#if agent}
		<footer class="grid gap-2 border-t border-border p-3">
			{#if offered.length}
				<ul class="flex flex-wrap gap-1.5" aria-label="Suggested replies">
					{#each offered as suggestion, i (i)}
						<li>
							<button
								type="button"
								class="rounded-full border-(length:--border-width) border-border bg-background px-3 py-1 text-xs text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
								onclick={() => send(suggestion)}>{suggestion}</button
							>
						</li>
					{/each}
				</ul>
			{/if}
			<Composer bind:this={composer} bind:value={draft} {busy} {speech} onsend={send} />
		</footer>
	{/if}
</section>
