<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { ChatTool, View } from '#lib/studio.ts';
	import { toolLine, viewOfTool, type Known } from './tool-lines.ts';

	/**
	 * One thing the assistant did during a reply, as a small quiet line: running, done, or not done
	 * and why. A call that put something on screen (options, logos, pictures, the review) offers to
	 * go there.
	 */
	let { tool, known, onsee }: { tool: ChatTool; known: Known; onsee?: (view: View) => void } = $props();

	const line = $derived(toolLine(tool, known));
	const view = $derived(onsee ? viewOfTool(tool) : undefined);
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
		{#if view && onsee}
			<button
				type="button"
				class="ms-1 inline-flex items-center gap-0.5 rounded-sm font-medium text-foreground underline-offset-2 transition-colors hover:underline focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
				onclick={() => onsee(view)}>{view === 'review' ? 'See the review' : 'See them'}<ArrowRight class="size-3" aria-hidden="true" /></button
			>
		{/if}
		{#if line.reason}<span class="block">{line.reason}</span>{/if}
	</span>
</li>
