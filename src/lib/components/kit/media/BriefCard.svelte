<script lang="ts">
	import type { Draft } from '#lib/brand.ts';
	import CopyButton from '../CopyButton.svelte';
	import { briefText, photoBrief } from './media.ts';

	/** The brief for a photographer or illustrator, set to read on the page and copied as plain text. */
	let { draft }: { draft: Draft } = $props();

	const parts = $derived(photoBrief(draft) ?? []);
	const text = $derived(briefText(draft.name, parts));
</script>

<div class="flex flex-col gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
	<div class="flex items-start justify-between gap-3">
		<div>
			<p class="eyebrow text-muted-foreground">For a photographer</p>
			<h3 class="heading mt-1 text-xl">The brief</h3>
		</div>
		<CopyButton {text} label="Copy brief" />
	</div>
	<dl class="grid gap-4 text-sm/6">
		{#each parts as part (part.title)}
			<div class="grid gap-1 border-t border-border pt-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
				<dt class="font-medium">{part.title}</dt>
				<dd class="text-muted-foreground">
					{#if part.list}
						<ul class="grid gap-0.5">
							{#each part.lines as line (line)}<li class="flex gap-2"><span aria-hidden="true">–</span>{line}</li>{/each}
						</ul>
					{:else}
						{#each part.lines as line (line)}<p>{line}</p>{/each}
					{/if}
				</dd>
			</div>
		{/each}
	</dl>
</div>
