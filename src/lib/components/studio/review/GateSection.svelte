<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import CircleDot from '@lucide/svelte/icons/circle-dot';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.ts';
	import { STATUS_NAMES, type GateStatus } from './review.ts';

	/**
	 * One gate of the review: its state and the line that sums it up, folding open to its findings.
	 * Which gates start open is the panel's choice; the person can fold any of them.
	 */
	let {
		id,
		title,
		note,
		status,
		summary,
		count,
		open,
		ontoggle,
		children
	}: {
		id: string;
		title: string;
		note: string;
		status: GateStatus;
		summary: string;
		/** How many findings are shown inside. */
		count: number;
		open: boolean;
		ontoggle: () => void;
		children: Snippet;
	} = $props();

	const ICONS = { passed: CircleCheck, current: CircleDot, reached: CircleDot, waiting: CircleCheck, later: CircleDashed };
	const Icon = $derived(ICONS[status]);
</script>

<section id="gate-{id}" class="scroll-mt-4" aria-labelledby="gate-{id}-title">
	<h3 id="gate-{id}-title" class="m-0">
		<button
			type="button"
			class={cn(
				'flex w-full items-start gap-3 rounded-lg border border-border bg-background px-4 py-3 text-start transition-colors outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50',
				status === 'current' && 'border-primary'
			)}
			aria-expanded={open}
			aria-controls="gate-{id}-body"
			onclick={ontoggle}
		>
			<Icon
				class={cn('mt-0.5 size-5 shrink-0', status === 'passed' || status === 'current' ? 'text-primary' : 'text-muted-foreground')}
				aria-hidden="true"
			/>
			<span class="grid min-w-0 flex-1 gap-0.5">
				<span class="flex flex-wrap items-baseline gap-x-2">
					<span class="heading text-base">{title}</span>
					<span class="eyebrow text-muted-foreground">{STATUS_NAMES[status]}</span>
				</span>
				<span class="text-sm break-words text-muted-foreground">{summary}</span>
			</span>
			{#if count}
				<span class="mt-0.5 rounded-full bg-muted px-2 text-xs leading-5 font-medium text-muted-foreground tabular-nums"
					>{count}<span class="sr-only"> shown</span></span
				>
			{/if}
			<ChevronDown class={cn('mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
		</button>
	</h3>
	<!-- Folded, the findings stay in the page but hidden, so the button always names what it controls. -->
	<div id="gate-{id}-body" class="grid gap-3 pt-3 sm:ps-8" hidden={!open}>
		<p class="text-xs text-muted-foreground">{note}</p>
		{@render children()}
	</div>
</section>
