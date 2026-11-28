<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Lock from '@lucide/svelte/icons/lock';
	import { VIEW_NAMES, type View } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { entryView, gateOfView, viewStatus, type GateEntry } from './frame.ts';

	/**
	 * The gates as a stepper, for any number of them: each with its number, whether it is passed,
	 * and what it still needs; the gate of the open view shows its views to move between. Picking a
	 * gate opens its first view that is not done. Gates not reached yet can be opened too (an
	 * existing brand is not held to the order), they only say that they come later.
	 */
	let {
		studio,
		entries,
		loose = [],
		onpick
	}: { studio: Studio; entries: GateEntry[]; loose?: View[]; onpick?: () => void } = $props();

	const active = $derived(gateOfView(entries, studio.view));

	function go(view: View) {
		studio.go(view);
		onpick?.();
	}

	function summary(entry: GateEntry): string {
		if (!studio.state.draft) return entry.index === 0 ? 'Start here' : 'Later';
		if (entry.passed) return 'Passed';
		if (!entry.reached) return `After ${entries[entry.index - 1]?.gate.title ?? 'the gate before'}`;
		const count = entry.missing.length;
		return count === 1 ? '1 thing to do' : `${count} things to do`;
	}

	const DOT: Record<string, string> = {
		done: 'bg-primary',
		open: 'bg-chart-1 ring-2 ring-chart-1/25',
		next: 'border-2 border-primary bg-background',
		later: 'border bg-muted'
	};
</script>

<nav aria-label="Gates">
	<ol class="grid gap-1">
		{#each entries as entry (entry.gate.id)}
			{@const isActive = active?.gate.id === entry.gate.id}
			<li class="relative">
				{#if entry.index < entries.length - 1}
					<!-- The line to the next gate: filled once this one is passed. -->
					<span
						class={['absolute top-9 bottom-[-0.25rem] left-[1.4375rem] w-px transition-colors', entry.passed ? 'bg-primary' : 'bg-border']}
						aria-hidden="true"
					></span>
				{/if}
				<button
					type="button"
					class={[
						'relative flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-start transition-colors',
						isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'
					]}
					aria-current={isActive ? 'step' : undefined}
					onclick={() => go(entryView(studio.state, entry))}
				>
					<span
						class={[
							'mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors',
							entry.passed
								? 'bg-primary text-primary-foreground'
								: entry.current && studio.state.draft
									? 'border-2 border-primary bg-background text-foreground'
									: 'border bg-background text-muted-foreground'
						]}
					>
						{#if entry.passed}
							<Check class="size-3.5" aria-label="Passed" />
						{:else if !entry.reached && studio.state.draft}
							<Lock class="size-3" aria-label="Not reached yet" />
						{:else}
							{entry.index + 1}
						{/if}
					</span>
					<span class="grid min-w-0 flex-1 gap-0.5">
						<span class="heading truncate text-sm">{entry.gate.title}</span>
						<span class={['text-xs', entry.current && !entry.passed && studio.state.draft ? 'text-foreground' : 'text-muted-foreground']}
							>{summary(entry)}</span
						>
					</span>
				</button>

				{#if isActive}
					<div class="ms-11 me-1 mt-1 mb-2 grid gap-2">
						<p class="text-xs text-muted-foreground">{entry.gate.note}</p>
						<ul class="grid gap-0.5">
							{#each entry.views as view (view)}
								{@const status = viewStatus(studio.state, view)}
								<li>
									<button
										type="button"
										class={[
											'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm transition-colors',
											studio.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
										]}
										aria-current={studio.view === view ? 'page' : undefined}
										onclick={() => go(view)}
									>
										<span
											class={['size-2 shrink-0 rounded-full transition-colors', studio.view === view ? 'bg-primary-foreground' : DOT[status.tone]]}
											aria-hidden="true"
										></span>
										<span class="min-w-0 flex-1 truncate">{VIEW_NAMES[view]}</span>
										<span class={['shrink-0 text-xs', studio.view === view ? 'text-primary-foreground/80' : 'text-muted-foreground']}
											>{status.text}</span
										>
									</button>
								</li>
							{/each}
						</ul>
						{#if entry.missing.length && studio.state.draft}
							<div class="grid gap-1 rounded-md border border-dashed px-2.5 py-2">
								<p class="text-xs font-medium">Still needed</p>
								<ul class="grid list-disc gap-0.5 ps-4 text-xs text-muted-foreground">
									{#each entry.missing.slice(0, 6) as line, i (i)}
										<li class="break-words">{line}</li>
									{/each}
									{#if entry.missing.length > 6}
										<li class="list-none">
											<button type="button" class="-ms-4 underline underline-offset-2 hover:text-foreground" onclick={() => go('review')}
												>and {entry.missing.length - 6} more in the review</button
											>
										</li>
									{/if}
								</ul>
							</div>
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ol>

	{#if loose.length}
		<ul class="mt-3 grid gap-0.5 border-t pt-3">
			{#each loose as view (view)}
				<li>
					<button
						type="button"
						class={[
							'flex w-full items-center rounded-md px-2.5 py-1.5 text-start text-sm transition-colors',
							studio.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
						]}
						onclick={() => go(view)}>{VIEW_NAMES[view]}</button
					>
				</li>
			{/each}
		</ul>
	{/if}
</nav>
