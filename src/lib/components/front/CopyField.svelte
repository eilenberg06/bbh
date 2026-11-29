<script lang="ts">
	/**
	 * A value to copy (an address, an invite link): read-only and selected on focus, so it can be
	 * copied by hand without script, with a copy button beside it. The button's name says what it
	 * copies (`label`), so a page with several of them reads them apart.
	 */
	let { id, label, value, copyLabel = 'Copy' }: { id: string; label: string; value: string; copyLabel?: string } = $props();

	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
			clearTimeout(timer);
			timer = setTimeout(() => (copied = false), 1400);
		} catch {
			// No clipboard (an insecure address, or permission refused): the field can still be copied by hand.
		}
	}
</script>

<div class="flex min-w-0 flex-wrap items-center gap-2">
	<label for={id} class="sr-only">{label}</label>
	<input
		{id}
		readonly
		{value}
		spellcheck="false"
		class="h-8 min-w-0 flex-1 basis-48 rounded-md border-(length:--border-width) border-input bg-background px-2 font-mono text-xs text-foreground"
		onfocus={(event) => event.currentTarget.select()}
	/>
	<button
		type="button"
		class="inline-flex h-7 items-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
		onclick={copy}
		aria-live="polite">{copied ? 'Copied' : copyLabel}<span class="sr-only">: {label}</span></button
	>
</div>
