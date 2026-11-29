<script lang="ts">
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import X from '@lucide/svelte/icons/x';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { personError } from './frame.ts';

	/**
	 * What went wrong, at the top of the panel, until it is dismissed, the next thing works, or the
	 * person moves to another panel (the frame clears it then).
	 *
	 * Nothing is said after something worked: a tool's reply is written for the model (lists, step
	 * ids, tool names, addresses) and is never shown to the person, and the panel that acted shows
	 * what changed. A refusal is said in its first sentence, with what belongs to the model taken out.
	 */
	let { studio }: { studio: Studio } = $props();
</script>

{#if studio.error}
	<div role="alert" class="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
		<CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
		<p class="min-w-0 flex-1 break-words">{personError(studio.error)}</p>
		<button
			type="button"
			class="-me-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-destructive/15"
			aria-label="Dismiss"
			onclick={() => (studio.error = null)}><X class="size-3.5" aria-hidden="true" /></button
		>
	</div>
{/if}
