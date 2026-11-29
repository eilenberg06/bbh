<script lang="ts">
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Mic from '@lucide/svelte/icons/mic';
	import Square from '@lucide/svelte/icons/square';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Speech } from './speech.svelte.ts';

	/**
	 * Where the person writes or speaks. The box grows with the text up to a few lines; Enter sends
	 * and Shift+Enter starts a new line (not while an input method is composing a word). While a
	 * reply is being written the person may already type the next message, but it is sent only once
	 * the reply is done, as the studio talks one turn at a time. The microphone switches to speaking;
	 * while it is on, a line above the box says whether it listens, thinks or speaks.
	 */
	let {
		value = $bindable(''),
		busy,
		speech,
		onsend,
		id = 'chat-text'
	}: {
		value?: string;
		/** A reply is being written. */
		busy: boolean;
		speech: Speech;
		onsend: (text: string) => void;
		id?: string;
	} = $props();

	let box = $state<HTMLTextAreaElement>();

	const STATUS_WORDS = {
		off: '',
		starting: 'Switching the microphone on…',
		listening: 'Listening. Speak when you are ready.',
		thinking: 'The assistant is thinking…',
		speaking: 'The assistant is speaking…'
	} as const;

	/** Grows the box with what is in it, up to its maximum height (then it scrolls). */
	function fit() {
		if (!box) return;
		box.style.height = 'auto';
		box.style.height = `${box.scrollHeight}px`;
	}

	$effect(() => {
		void value;
		fit();
	});

	export function focus() {
		box?.focus();
	}

	function send() {
		const text = value.trim();
		if (!text || busy) return;
		value = '';
		onsend(text);
	}

	function keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
		event.preventDefault();
		send();
	}
</script>

<div class="grid gap-2">
	{#if speech.on}
		<div class="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-xs" role="status" aria-live="polite">
			<span
				class={[
					'mt-1 size-2 shrink-0 rounded-full',
					speech.status === 'listening' ? 'bg-primary motion-safe:animate-pulse' : 'bg-muted-foreground'
				]}
				aria-hidden="true"
			></span>
			<span class="min-w-0 flex-1">
				<span class="text-muted-foreground">{STATUS_WORDS[speech.status]}</span>
				{#if speech.heard}<span class="block break-words text-foreground">{speech.heard}</span>{/if}
			</span>
		</div>
	{/if}
	{#if speech.problem}
		<p class="text-xs text-destructive" role="alert">{speech.problem}</p>
	{/if}
	<form
		class="flex items-end gap-2 rounded-lg border border-input bg-background p-1.5 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring dark:bg-input/30"
		onsubmit={(event) => {
			event.preventDefault();
			send();
		}}
	>
		<label for={id} class="sr-only">Message to the assistant</label>
		<textarea
			{id}
			bind:this={box}
			bind:value
			onkeydown={keydown}
			rows="1"
			placeholder={speech.on ? 'Speak, or write here' : 'Write to the assistant'}
			class="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-2 py-1.5 text-base outline-none placeholder:text-muted-foreground md:text-sm"
			aria-describedby="{id}-hint"
		></textarea>
		<span id="{id}-hint" class="sr-only">Enter sends, Shift and Enter starts a new line.</span>
		<Button
			variant={speech.on ? 'secondary' : 'ghost'}
			size="icon-sm"
			aria-pressed={speech.on}
			aria-label={speech.on ? 'Stop speaking' : 'Speak instead of typing'}
			title={speech.on ? 'Stop speaking' : 'Speak instead of typing'}
			disabled={speech.status === 'starting'}
			onclick={() => void speech.toggle()}
		>
			{#if speech.on}<Square />{:else}<Mic />{/if}
		</Button>
		<Button type="submit" size="icon-sm" aria-label="Send" title="Send" disabled={busy || !value.trim()}>
			<ArrowUp />
		</Button>
	</form>
</div>
