<script lang="ts">
	import type { Term } from './words.ts';

	/**
	 * Words the brand's material says to use or to avoid, each with the sentence that says so and
	 * where it stands, so a writer can check the rule at its source.
	 */
	let { use, avoid }: { use: Term[]; avoid: Term[] } = $props();
</script>

{#snippet column(title: string, terms: Term[], marker: string)}
	<div class="min-w-0">
		<h3 class="eyebrow text-muted-foreground">{title}</h3>
		{#if terms.length}
			<ul class="mt-3 grid">
				{#each terms as term (term.word)}
					<li class="border-t border-border py-4 break-inside-avoid">
						<p class="heading flex items-baseline gap-3 text-2xl/8">
							<span class="size-2 shrink-0 translate-y-[-0.2em] rounded-full {marker}" aria-hidden="true"></span>
							<span class={marker === 'bg-destructive' ? 'line-through decoration-destructive decoration-2' : ''}>{term.word}</span>
						</p>
						{#if term.instead}<p class="mt-1 ps-5 text-base/7">{marker === 'bg-destructive' ? 'Say' : 'Instead of'} {term.instead}.</p>{/if}
						<p class="mt-1 ps-5 text-sm/6 text-muted-foreground">“{term.quote}” <span class="whitespace-nowrap">({term.from})</span></p>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-3 border-t border-border py-4 text-base/7 text-muted-foreground italic">None named in the material.</p>
		{/if}
	</div>
{/snippet}

<div class="grid gap-10 @3xl:grid-cols-2">
	{@render column('Words to use', use, 'bg-primary')}
	{@render column('Words to avoid', avoid, 'bg-destructive')}
</div>
