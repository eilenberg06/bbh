<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Copy from '@lucide/svelte/icons/copy';
	import { copyText } from '#lib/components/kit/shell/copy.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';

	/**
	 * A command, an address or a block of configuration, set as code with a button that copies it.
	 * One line scrolls sideways on wide screens and breaks on phones (always, with `wrap`); a block keeps its lines. A `placeholder` in the text (the key an
	 * address needs) is marked, so the reader sees what to replace before they paste.
	 */
	let {
		text,
		label,
		block = false,
		wrap = false,
		placeholder,
		class: className
	}: { text: string; label: string; block?: boolean; wrap?: boolean; placeholder?: string; class?: string } = $props();

	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	let failed = $state(false);

	async function copy() {
		const done = await copyText(text);
		copied = done;
		failed = !done;
		clearTimeout(timer);
		timer = setTimeout(() => (copied = failed = false), done ? 1600 : 2400);
	}

	const parts = $derived(placeholder ? text.split(placeholder) : [text]);
</script>

{#snippet content()}
	{#each parts as part, i (i)}{part}{#if i < parts.length - 1}<mark class="rounded-sm bg-primary/15 px-0.5 text-foreground">{placeholder}</mark>{/if}{/each}
{/snippet}

<div class={cn('flex min-w-0 items-start gap-1 rounded-md border border-border bg-muted/60 ps-3 pe-1 text-foreground', 'py-1', className)}>
	{#if block}
		<!-- It may scroll, so it takes focus for the keyboard to scroll it. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<pre class="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-xs/relaxed" tabindex="0" aria-label={label}><code>{@render content()}</code></pre>
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<code class={['min-w-0 flex-1 py-1.5 font-mono text-xs/relaxed', wrap ? 'break-all' : 'break-all sm:overflow-x-auto sm:break-normal sm:whitespace-nowrap']} tabindex="0" aria-label={label}>{@render content()}</code>
	{/if}
	<Button variant="ghost" size="icon-sm" onclick={copy} aria-label="Copy {label}" title="Copy" class="no-print shrink-0">
		{#if copied}<Check aria-hidden="true" />{:else}<Copy aria-hidden="true" />{/if}
	</Button>
	<span class="sr-only" aria-live="polite">{copied ? 'Copied' : failed ? 'Not copied: select the text to copy it' : ''}</span>
</div>
