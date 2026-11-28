<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { VIEW_NAMES, type View } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { entryView, gateOfView, gateSummary, stillNeeded, viewStatus, type GateEntry } from './frame.ts';

	/**
	 * The gates as a stepper, for any number of them: one compact line each, with its number or a
	 * check, its name and a word on where it stands, so a dozen and more still fit a laptop's
	 * height. The gate of the open view unfolds to what it is about, its views (where it has more
	 * than one) and what it still needs. Picking a gate opens its first view that is not done.
	 * Gates not reached yet can be opened too (an existing brand is not held to the order); one
	 * whose own work is already done says so and only waits for the gates before it.
	 */
	let {
		studio,
		entries,
		loose = [],
		onpick
	}: { studio: Studio; entries: GateEntry[]; loose?: View[]; onpick?: () => void } = $props();

	const active = $derived(gateOfView(entries, studio.view));
	const started = $derived(studio.state.draft !== null);
	const passed = $derived(entries.filter((entry) => entry.passed).length);

	function go(view: View) {
		studio.go(view);
		onpick?.();
	}

	const DOT: Record<string, string> = {
		done: 'bg-primary',
		open: 'bg-chart-1 ring-2 ring-chart-1/25',
		next: 'border-2 border-primary bg-background',
		later: 'border bg-muted'
	};
</script>

<nav aria-label="Gates">
	{#if started}
		<p class="mb-1 px-2.5 text-xs text-muted-foreground tabular-nums">{passed} of {entries.length} gates passed</p>
	{/if}
	<ol class="grid">
		{#each entries as entry (entry.gate.id)}
			{@const isActive = active?.gate.id === entry.gate.id}
			{@const summary = gateSummary(entry, entries, started)}
			{@const waiting = started && !entry.passed && !entry.reached && entry.missing.length === 0}
			<li class="relative">
				{#if entry.index < entries.length - 1}
					<!-- The line to the next gate: filled once this one is passed. -->
					<span
						class={['absolute top-6 bottom-[-0.375rem] left-[1.28125rem] w-px transition-colors', entry.passed ? 'bg-primary' : 'bg-border']}
						aria-hidden="true"
					></span>
				{/if}
				<button
					type="button"
					class={[
						'relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start transition-colors',
						isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'
					]}
					aria-current={isActive ? 'step' : undefined}
					onclick={() => go(entryView(studio.state, entry))}
				>
					<span
						class={[
							'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums transition-colors',
							entry.passed
								? 'bg-primary text-primary-foreground'
								: entry.current && started
									? 'border-2 border-primary bg-background text-foreground'
									: waiting
										? 'border border-primary bg-background text-primary'
										: 'border bg-background text-muted-foreground'
						]}
					>
						{#if entry.passed || waiting}
							<Check class="size-3" aria-hidden="true" />
						{:else}
							{entry.index + 1}
						{/if}
					</span>
					<span class={['min-w-0 flex-1 truncate text-sm', entry.current && started ? 'font-medium' : '']}>{entry.gate.title}</span>
					<span
						class={[
							'shrink-0 text-xs',
							entry.current && !entry.passed && started ? 'text-foreground' : 'text-muted-foreground'
						]}>{summary}</span
					>
				</button>

				{#if isActive}
					<div class="ms-10 me-1 mt-0.5 mb-2 grid gap-2">
						<p class="text-xs text-muted-foreground">{entry.gate.note}</p>
						{#if entry.views.length > 1}
							<ul class="grid gap-0.5">
								{#each entry.views as view (view)}
									{@const status = viewStatus(studio.state, view)}
									<li>
										<button
											type="button"
											class={[
												'flex w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm transition-colors',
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
						{:else if entry.views[0] && studio.view !== entry.views[0]}
							<button
								type="button"
								class="w-fit text-xs font-medium underline underline-offset-2 hover:text-foreground"
								onclick={() => go(entry.views[0])}>Open {VIEW_NAMES[entry.views[0]]}</button
							>
						{/if}
						{#if entry.missing.length && started}
							{@const needed = stillNeeded(entry)}
							<div class="grid gap-1 rounded-md border border-dashed px-2.5 py-2">
								<p class="text-xs font-medium">Still needed</p>
								<ul class="grid list-disc gap-0.5 ps-4 text-xs text-muted-foreground">
									{#if needed.elsewhere}
										<li class="break-words">
											{needed.elsewhere === 1 ? '1 thing' : `${needed.elsewhere} things`} from the gates before it:
											<button type="button" class="underline underline-offset-2 hover:text-foreground" onclick={() => go('review')}
												>see the review</button
											>
										</li>
									{/if}
									{#each needed.lines.slice(0, 5) as line, i (i)}
										<li class="break-words">{line}</li>
									{/each}
									{#if needed.lines.length > 5}
										<li class="list-none">
											<button type="button" class="-ms-4 underline underline-offset-2 hover:text-foreground" onclick={() => go('review')}
												>and {needed.lines.length - 5} more in the review</button
											>
										</li>
									{/if}
								</ul>
							</div>
						{:else if waiting && entries[entry.index - 1]}
							<p class="text-xs text-muted-foreground">Its own work is done; it passes once the gates before it do.</p>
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
