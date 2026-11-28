<script lang="ts">
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import X from '@lucide/svelte/icons/x';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { noticeLine } from './frame.ts';

	/**
	 * What went wrong and what just happened. An error stays until it is dismissed or the next
	 * thing works; a notice (the first lines of a tool's reply) shows for a few seconds at the
	 * bottom, longer while the pointer or the keyboard is on it.
	 */
	let { studio }: { studio: Studio } = $props();

	let shown = $state<string | null>(null);
	let held = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	// `studio.notice` is left as it is: a panel may still show it.
	function hide() {
		shown = null;
	}

	$effect(() => {
		const text = studio.notice ? noticeLine(studio.notice) : '';
		if (!text) return;
		shown = text;
	});

	$effect(() => {
		if (!shown || held) return;
		// Long enough to read: a little more for a longer line.
		timer = setTimeout(hide, Math.min(12000, 4000 + shown.length * 40));
		return () => clearTimeout(timer);
	});
</script>

{#if studio.error}
	<div role="alert" class="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
		<CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
		<p class="min-w-0 flex-1 break-words whitespace-pre-line">{studio.error}</p>
		<button
			type="button"
			class="-me-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-destructive/15"
			aria-label="Dismiss"
			onclick={() => (studio.error = null)}><X class="size-3.5" aria-hidden="true" /></button
		>
	</div>
{/if}

<div class="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4" role="status" aria-live="polite">
	{#if shown}
		<div
			class="pointer-events-auto flex max-w-xl items-start gap-3 rounded-lg border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg"
			role="presentation"
			onmouseenter={() => (held = true)}
			onmouseleave={() => (held = false)}
			onfocusin={() => (held = true)}
			onfocusout={() => (held = false)}
		>
			<p class="line-clamp-3 min-w-0 flex-1">{shown}</p>
			<button
				type="button"
				class="-me-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
				aria-label="Dismiss"
				onclick={hide}><X class="size-3.5" aria-hidden="true" /></button
			>
		</div>
	{/if}
</div>
