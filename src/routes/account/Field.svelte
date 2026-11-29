<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Input } from '#lib/components/ui/input/index.ts';

	/**
	 * A labelled input with its error right under it. The error is tied to the input
	 * (`aria-describedby`, `aria-invalid`), so a screen reader reads it with the field, and the field
	 * with an error takes the focus when the page comes back from a refused post.
	 */
	let {
		id,
		label,
		error,
		hint,
		...rest
	}: { id: string; label: string; error?: string; hint?: string; type?: 'text' | 'email' | 'password' } & Omit<
		HTMLInputAttributes,
		'id' | 'type' | 'files'
	> = $props();

	const described = $derived([error ? `${id}-error` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined);
</script>

<div class="grid gap-2">
	<label for={id} class="text-sm leading-none font-medium">{label}</label>
	<!-- svelte-ignore a11y_autofocus -->
	<Input {id} aria-invalid={error ? 'true' : undefined} aria-describedby={described} autofocus={!!error || undefined} {...rest} />
	{#if hint && !error}
		<p id="{id}-hint" class="text-xs text-muted-foreground">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" class="text-sm text-destructive">{error}</p>
	{/if}
</div>
