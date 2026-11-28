<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';

	/**
	 * A value to copy (an address, an invite link): read-only and selected on focus, so it can be
	 * copied by hand without script, with a copy button beside it.
	 */
	let { id, label, value, copyLabel = 'Copy' }: { id: string; label: string; value: string; copyLabel?: string } = $props();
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
	<CopyButton text={value} label={copyLabel} />
</div>
