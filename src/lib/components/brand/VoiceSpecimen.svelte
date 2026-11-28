<script lang="ts">
	import type { Voice } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';

	/** A voice: what it is like, and the same three lines every voice is asked to write. */
	let { voice }: { voice: Voice } = $props();
</script>

<div class="grid gap-6 @3xl:grid-cols-[3fr_2fr] @3xl:gap-10">
	<div class="grid content-start gap-4">
		<p class="heading text-3xl/[1.1] @xl:text-4xl/[1.08]">{voice.samples.headline}</p>
		<p class="max-w-[58ch] text-base/7 text-pretty">{voice.samples.body}</p>
		<div><Button>{voice.samples.button}</Button></div>
	</div>
	<dl class="grid content-start">
		{#each voice.traits as { trait, description } (trait)}
			<div class="border-t border-border py-3">
				<dt class="text-sm font-semibold">{trait}</dt>
				<dd class="mt-0.5 text-sm text-muted-foreground">{description}</dd>
			</div>
		{/each}
	</dl>
</div>
