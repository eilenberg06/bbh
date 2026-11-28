<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { at } from '#lib/at.ts';
	import { STEPS, type Draft, type Step } from '#lib/brand.ts';
	import { STEP_NAMES, stateOf, type Mode } from './kit.ts';

	/**
	 * The nine decisions in order, with where each stands. On the app's pages a step links to its
	 * options page; in a standalone document it is only text.
	 */
	let {
		draft,
		current,
		mode,
		standalone = false
	}: { draft: Draft; current?: Step; mode: Mode; standalone?: boolean } = $props();

	const STATES = { decided: 'decided', open: 'options open', next: 'up next', later: 'not yet' };
	const query = $derived(mode === 'dark' ? '?mode=dark' : '');
</script>

<!-- `relative`: the hidden labels are positioned, and must scroll with the list instead of widening the page. -->
<nav aria-label="Steps" class="no-print relative -mx-3 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0">
	<ol class="flex w-max gap-1.5 text-[13px]">
		{#each [...STEPS, 'logo' as const] as step (step)}
			{@const state = stateOf(draft, step)}
			{@const href = standalone || step === 'logo' ? undefined : at(`/brand/options/${step}${query}`)}
			<li>
				<svelte:element
					this={href ? 'a' : 'span'}
					{href}
					aria-current={step === current ? 'step' : undefined}
					class={[
						'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 whitespace-nowrap transition-colors',
						step === current ? 'border-foreground bg-foreground text-background' : 'border-border',
						step !== current && (state === 'later' ? 'text-muted-foreground' : 'text-foreground'),
						href && step !== current && 'hover:bg-accent'
					]}
				>
					{#if state === 'decided'}
						<Check class="size-3.5" aria-hidden="true" />
					{:else}
						<span
							class={[
								'size-2 rounded-full border border-current',
								state === 'open' && 'bg-current',
								state === 'later' && 'opacity-50'
							]}
							aria-hidden="true"
						></span>
					{/if}
					{STEP_NAMES[step]}
					<span class="sr-only">({STATES[state]})</span>
				</svelte:element>
			</li>
		{/each}
	</ol>
</nav>
