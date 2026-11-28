<script lang="ts">
	import type { Motion } from '#lib/brand.ts';
	import CodeBlock from './CodeBlock.svelte';
	import { durationMs, pointsOf, snippetsOf, springOf } from './motion.ts';

	/**
	 * The motion written out for other tools, one tool at a time on screen and all of them on paper,
	 * with the spring that comes closest to the curve.
	 */
	let { motion }: { motion: Motion } = $props();

	const snippets = $derived(snippetsOf(motion));
	let chosen = $state('css');
	const points = $derived(pointsOf(motion.easing));
	const spring = $derived(points ? springOf(points, durationMs(motion.duration) ?? 150) : undefined);

	function keys(event: KeyboardEvent) {
		const index = snippets.findIndex((snippet) => snippet.id === chosen);
		const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
		if (!by) return;
		event.preventDefault();
		chosen = snippets[(index + by + snippets.length) % snippets.length].id;
		(event.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-id="${chosen}"]`)?.focus();
	}
</script>

<div class="grid gap-6 lg:grid-cols-[1fr_16rem]">
	<div class="grid min-w-0 content-start gap-4">
		<div class="no-print flex flex-wrap gap-1.5" role="tablist" aria-label="Tool" tabindex="-1" onkeydown={keys}>
			{#each snippets as snippet (snippet.id)}
				<button
					type="button"
					role="tab"
					data-id={snippet.id}
					aria-selected={chosen === snippet.id}
					aria-controls={`motion-${snippet.id}`}
					tabindex={chosen === snippet.id ? 0 : -1}
					class={[
						'h-8 rounded-md px-3 text-sm transition-colors',
						chosen === snippet.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
					]}
					onclick={() => (chosen = snippet.id)}>{snippet.label}</button
				>
			{/each}
		</div>
		{#each snippets as snippet (snippet.id)}
			<div id={`motion-${snippet.id}`} role="tabpanel" class={chosen === snippet.id ? '' : 'hidden print:block'}>
				<CodeBlock label={snippet.label} note={snippet.note} text={snippet.code} />
			</div>
		{/each}
	</div>

	{#if spring}
		<div class="content-start rounded-xl bg-muted/60 p-5">
			<p class="eyebrow text-muted-foreground">As a spring</p>
			<dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
				{#each [['Stiffness', spring.stiffness], ['Damping', spring.damping], ['Mass', 1], ['Damping ratio', spring.dampingRatio], ['Response', `${spring.response} s`], ['Bounce', spring.bounce]] as [name, value] (name)}
					<div>
						<dt class="text-xs text-muted-foreground">{name}</dt>
						<dd class="font-mono text-lg">{value}</dd>
					</div>
				{/each}
			</dl>
			<p class="mt-4 text-xs/5 text-muted-foreground">
				{spring.bounce > 0
					? 'Swings past the end once, as the curve does, and settles in about the same time.'
					: 'Settles without swinging past the end, in about the same time as the curve.'}
				A spring and a curve never move exactly alike: start from these and judge by eye.
			</p>
		</div>
	{:else}
		<p class="text-sm text-muted-foreground">
			This easing ({motion.easing}) is not a curve, so it has no control points or spring; the CSS, Tailwind and JavaScript forms carry it as it is.
		</p>
	{/if}
</div>
