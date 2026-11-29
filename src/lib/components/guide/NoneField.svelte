<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import SendHorizontal from '@lucide/svelte/icons/send-horizontal';
	import type { Snippet } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.ts';

	/**
	 * "None of these" under a row of answers: one text field where the person says what to change
	 * or describes another option, and a send button. Quieter than the tiles above it: no card, a
	 * small label, one line of what the field does. What sending does is the screen's business;
	 * `children` is room for what came back (a reply, a question to confirm).
	 */
	let {
		label,
		hint,
		busy = false,
		disabled = false,
		lang,
		onsend,
		children
	}: {
		label: string;
		/** What the field does, in one quiet line. */
		hint: string;
		busy?: boolean;
		disabled?: boolean;
		lang?: string;
		/** Sends the words; resolves true when they were taken (the field then empties). */
		onsend: (text: string) => Promise<boolean>;
		children?: Snippet;
	} = $props();

	const uid = $props.id();
	let text = $state('');

	async function send(event: SubmitEvent) {
		event.preventDefault();
		const said = text.trim();
		if (!said || busy || disabled) return;
		if (await onsend(said)) text = '';
	}
</script>

<div class="grid max-w-3xl gap-3">
<form class="grid gap-1.5" onsubmit={send} aria-busy={busy}>
	<label for="{uid}-note" class="text-sm font-medium">{label}</label>
	<div class="flex items-stretch gap-2">
		<input
			id="{uid}-note"
			bind:value={text}
			{lang}
			maxlength={600}
			autocomplete="off"
			aria-describedby="{uid}-hint"
			class="h-10 w-full min-w-0 flex-1 rounded-md border-(length:--border-width) border-input bg-background px-3 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring sm:text-sm dark:bg-input/30"
			disabled={busy}
		/>
		<Button type="submit" variant="outline" class="h-10" disabled={busy || disabled || !text.trim()}>
			{#if busy}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<SendHorizontal aria-hidden="true" />{/if}
			<span class="max-sm:sr-only">Send</span>
		</Button>
	</div>
	<p id="{uid}-hint" class="text-xs text-muted-foreground">{hint}</p>
</form>
{@render children?.()}
</div>
