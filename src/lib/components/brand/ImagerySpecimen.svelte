<script lang="ts">
	import type { Imagery } from '#lib/brand.ts';

	/** An imagery style. There are no pictures yet, so it is told: one sentence and its attributes. */
	let { imagery }: { imagery: Imagery } = $props();
</script>

<div class="grid gap-5 @3xl:grid-cols-[3fr_2fr] @3xl:gap-10">
	<p class="heading text-2xl/[1.2] @xl:text-3xl/[1.15]">{imagery.summary}</p>
	<ul class="grid content-start">
		{#each imagery.attributes as attribute, i (attribute)}
			<li class="flex items-baseline gap-3 border-t border-border py-2.5 text-sm">
				<span class="font-mono text-[11px] text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
				{attribute}
			</li>
		{/each}
	</ul>
</div>
