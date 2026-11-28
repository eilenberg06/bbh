<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.ts';

	/**
	 * Copies a text to the clipboard when clicked and says so for a moment. Use it for every value
	 * of the kit a person may want to take away: a hex value, a CSS rule, an install command.
	 * With children it wraps them (a swatch that copies its hex); without, it is a small button.
	 */
	let {
		text,
		label = 'Copy',
		class: className,
		children
	}: { text: string; label?: string; class?: string; children?: Snippet<[boolean]> } = $props();

	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			clearTimeout(timer);
			timer = setTimeout(() => (copied = false), 1400);
		} catch {
			// No clipboard (an insecure address, or permission refused): nothing to say.
		}
	}
</script>

{#if children}
	<button type="button" class={cn('cursor-copy text-start', className)} onclick={copy} title={`Copy ${text}`}>
		{@render children(copied)}
	</button>
{:else}
	<button
		type="button"
		class={cn(
			'no-print inline-flex h-7 items-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
			className
		)}
		onclick={copy}
		aria-live="polite">{copied ? 'Copied' : label}</button
	>
{/if}
