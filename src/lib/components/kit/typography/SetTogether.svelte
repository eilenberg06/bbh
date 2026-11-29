<script lang="ts">
	import type { Draft } from '#lib/brand.ts';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { styleOfStep, type Scale, type ScaleStep } from './scale.ts';

	/**
	 * Headings and text set together the way a page of the brand would be: display line, lead,
	 * running text, a section heading, a button and a caption, all in the brand's own words, with
	 * the step each one uses beside it on wide screens.
	 */
	let { draft, scale, copy }: { draft: Draft; scale: Scale; copy: Copy } = $props();

	const step = (id: string) => scale.steps.find((entry) => entry.id === id) as ScaleStep;
	const { mission, positioning, purpose, audience, vision } = $derived(draft.strategy);

	type Line = { id: string; text: string };
	const lines = $derived(
		(
			[
				{ id: 'caption', text: draft.name },
				{ id: 'display', text: copy.headline },
				{ id: 'lead', text: mission && mission !== copy.body ? mission : (positioning ?? '') },
				{ id: 'body', text: copy.body },
				{ id: 'h3', text: purpose && purpose !== copy.headline ? purpose : (vision ?? '') },
				{ id: 'body', text: audience ?? '' }
			] satisfies Line[]
		).filter((line) => line.text.trim())
	);
</script>

<div class="rounded-lg border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-8">
	<div class="grid gap-5">
		{#each lines as line, index (index)}
			{@const s = step(line.id)}
			<div class="grid gap-1 md:grid-cols-[7rem_1fr] md:gap-6">
				<span class="eyebrow pt-[0.35em] text-muted-foreground">{s.name}</span>
				<p
					lang={draft.language}
					class={['min-w-0 break-words text-pretty', line.id === 'caption' ? 'text-muted-foreground uppercase' : '', s.role === 'body' ? 'max-w-[65ch]' : line.id === 'display' ? 'max-w-[20ch]' : 'max-w-[34ch]']}
					style="{styleOfStep(s)}{line.id === 'caption' ? ';letter-spacing:0.06em' : ''}"
				>
					{line.text}
				</p>
			</div>
		{/each}
		<div class="grid gap-1 md:grid-cols-[7rem_1fr] md:gap-6">
			<span class="eyebrow pt-2 text-muted-foreground">Small</span>
			<div class="flex flex-wrap gap-2">
				<Button>{copy.button}</Button>
			</div>
		</div>
	</div>
</div>
