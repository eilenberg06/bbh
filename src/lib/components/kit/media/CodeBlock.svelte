<script lang="ts">
	import CopyButton from '../CopyButton.svelte';

	/**
	 * A piece of text to take away (a prompt, a CSS rule, a brief) with its label and a copy button.
	 * `mono` sets it as code; without it the text reads as prose.
	 */
	let { label, note, text, mono = true }: { label?: string; note?: string; text: string; mono?: boolean } = $props();
</script>

<div class="grid min-w-0 content-start gap-2">
	{#if label || note}
		<div class="flex items-end justify-between gap-3">
			<div class="min-w-0">
				{#if label}<p class="text-sm font-medium">{label}</p>{/if}
				{#if note}<p class="text-sm text-muted-foreground">{note}</p>{/if}
			</div>
			<CopyButton {text} />
		</div>
	{/if}
	<div class="relative min-w-0">
		<pre
			class={[
				'max-w-full overflow-x-auto rounded-lg border-(length:--border-width) border-border bg-muted/50 p-4 text-sm/6 whitespace-pre-wrap break-words',
				mono ? 'font-mono text-[13px]/6' : 'font-sans'
			]}>{text}</pre>
		{#if !label && !note}<CopyButton {text} class="absolute top-2 right-2" />{/if}
	</div>
</div>
