<script lang="ts">
	import type { Voice } from '#lib/brand.ts';
	import { ruleParts } from './words.ts';

	/**
	 * The voice's traits as rules to write by: the trait in the heading face, and its rule cut into
	 * what to do and what not to (together they are the rule as written, so it is not repeated).
	 * A side the rule says nothing about says so, rather than being filled in.
	 */
	let { traits }: { traits: Voice['traits'] } = $props();

	const rules = $derived(traits.map((trait) => ({ ...trait, ...ruleParts(trait.description) })));
</script>

<ol class="grid border-b border-border">
	{#each rules as { trait, dos, donts }, i (trait)}
		<li class="grid gap-x-10 gap-y-4 border-t border-border py-8 break-inside-avoid @3xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
			<div>
				<p class="font-mono text-xs text-muted-foreground tabular-nums">{String(i + 1).padStart(2, '0')}</p>
				<h3 class="heading mt-1 text-3xl/tight">{trait}</h3>
			</div>
			<div class="min-w-0">
				<div class="grid gap-4 @2xl:grid-cols-2 @2xl:gap-8">
					<div class="border-s-2 border-primary ps-4">
						<p class="eyebrow text-muted-foreground">Do</p>
						{#if dos.length}
							<ul class="mt-2 grid gap-1 text-lg/8 text-pretty">
								{#each dos as line (line)}<li>{line}</li>{/each}
							</ul>
						{:else}
							<p class="mt-2 text-base/8 text-muted-foreground italic">The rule names only what to leave out.</p>
						{/if}
					</div>
					<div class="border-s-2 border-destructive ps-4">
						<p class="eyebrow text-muted-foreground">Don’t</p>
						{#if donts.length}
							<ul class="mt-2 grid gap-1 text-lg/8 text-pretty">
								{#each donts as line (line)}<li>{line}</li>{/each}
							</ul>
						{:else}
							<p class="mt-2 text-base/8 text-muted-foreground italic">The rule says only what to do.</p>
						{/if}
					</div>
				</div>
			</div>
		</li>
	{/each}
</ol>
