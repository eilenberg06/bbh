<script lang="ts">
	import type { Snippet } from 'svelte';
	import { copyText } from '#lib/components/kit/shell/copy.ts';
	import { cn } from '#lib/utils.ts';

	/**
	 * Copies a text to the clipboard when clicked and says so for a moment. Use it for every value
	 * of the kit a person may want to take away: a hex value, a CSS rule, an install command.
	 * With children it wraps them (a swatch that copies its hex); without, it is a small button.
	 * `what` says what it copies to a screen reader, where many buttons share one label ("Copy link").
	 */
	let {
		text,
		label = 'Copy',
		what,
		class: className,
		children
	}: { text: string; label?: string; what?: string; class?: string; children?: Snippet<[boolean]> } = $props();

	let copied = $state(false);
	let failed = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		const done = await copyText(text);
		copied = done;
		failed = !done;
		clearTimeout(timer);
		timer = setTimeout(() => (copied = failed = false), done ? 1400 : 2400);
	}
</script>

{#if children}
	<button type="button" class={cn('cursor-copy text-start', className)} onclick={copy} title={`Copy ${text}`}>
		{@render children(copied)}
		<!-- The children show "copied" their own way; a screen reader hears it here. -->
		<span class="sr-only" aria-live="polite">{copied ? 'Copied' : failed ? 'Not copied: select the text to copy it' : ''}</span>
	</button>
{:else}
	<button
		type="button"
		class={cn(
			'no-print inline-flex h-7 items-center rounded-md border-(length:--border-width) border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
			className
		)}
		onclick={copy}
		aria-live="polite">{copied ? 'Copied' : failed ? 'Select it to copy' : label}{#if what}<span class="sr-only">: {what}</span>{/if}</button
	>
{/if}
