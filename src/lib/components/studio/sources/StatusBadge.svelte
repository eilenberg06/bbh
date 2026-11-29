<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import CircleExclamationPoint from '@lucide/svelte/icons/circle-exclamation-point';
	import Clock from '@lucide/svelte/icons/clock';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { SourceStatus } from '#lib/intake.ts';
	import { STATUS_NAMES } from './describe.ts';

	/**
	 * Where a source stands, as a small label that also reads without colour. Plain text: changes are
	 * announced once, with the source's name, by the list's tally line (`SourceList`), not by every badge.
	 */
	let { status }: { status: SourceStatus } = $props();
</script>

<span
	class={[
		'inline-flex shrink-0 items-center gap-1 rounded-full border-(length:--border-width) px-2 py-0.5 text-xs font-medium',
		status === 'read' && 'border-transparent bg-primary/10 text-foreground',
		status === 'failed' && 'border-destructive/30 bg-destructive/10 text-destructive',
		(status === 'queued' || status === 'reading') && 'border-border text-muted-foreground'
	]}
>
	{#if status === 'read'}
		<Check class="size-3" aria-hidden="true" />
	{:else if status === 'failed'}
		<CircleExclamationPoint class="size-3" aria-hidden="true" />
	{:else if status === 'reading'}
		<LoaderCircle class="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
	{:else}
		<Clock class="size-3" aria-hidden="true" />
	{/if}
	{STATUS_NAMES[status]}
</span>
