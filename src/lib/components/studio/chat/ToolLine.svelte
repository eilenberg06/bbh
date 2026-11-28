<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { ChatTool } from '#lib/studio.ts';
	import { toolLine, type Known } from './tool-lines.ts';

	/** One thing the assistant did during a reply, as a small quiet line: running, done, or not done and why. */
	let { tool, known }: { tool: ChatTool; known: Known } = $props();

	const line = $derived(toolLine(tool, known));
</script>

<li class="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
	{#if line.state === 'running'}
		<LoaderCircle class="mt-px size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
	{:else if line.state === 'done'}
		<Check class="mt-px size-3.5 shrink-0 text-primary" aria-hidden="true" />
	{:else}
		<CircleAlert class="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
	{/if}
	<span class="min-w-0 break-words">
		<span class={line.state === 'failed' ? 'text-foreground' : undefined}>{line.text}</span>
		{#if line.state === 'running'}<span class="sr-only">(in progress)</span>{/if}
		{#if line.reason}<span class="block">{line.reason}</span>{/if}
	</span>
</li>
