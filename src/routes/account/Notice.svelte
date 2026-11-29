<script lang="ts">
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Info from '@lucide/svelte/icons/info';
	import type { Snippet } from 'svelte';

	/** A message for the whole form (a lockout, the code service missing), a confirmation, or a plain note. */
	let { tone = 'error', children }: { tone?: 'error' | 'done' | 'info'; children: Snippet } = $props();

	const Icon = $derived(tone === 'error' ? CircleAlert : tone === 'done' ? CircleCheck : Info);
</script>

<div
	role={tone === 'error' ? 'alert' : 'status'}
	class={[
		'flex gap-2.5 rounded-lg border-(length:--border-width) p-3 text-sm',
		// The sentence in the text colour: red text on the red tint falls short of 4.5 to 1; the edge and the icon carry the red.
		tone === 'error' ? 'border-destructive/60 bg-destructive/5 text-foreground' : 'border-border bg-muted text-foreground'
	]}
>
	<Icon class={['mt-0.5 size-4 shrink-0', tone === 'error' && 'text-destructive']} aria-hidden="true" />
	<p class="min-w-0">{@render children()}</p>
</div>
