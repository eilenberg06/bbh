<script lang="ts">
	import type { Voice } from '#lib/brand.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { wordCount } from './words.ts';

	/**
	 * The voice's three sample lines set as what they are: a headline, a paragraph under it and the
	 * button that ends it, on a sheet of the brand's own surface. Beside it, each line with its
	 * length and a copy button, for writers matching it.
	 */
	let { voice, name, lang }: { voice: Voice; name: string; /** The language the lines are written in. */ lang?: string } = $props();

	const lines = $derived([
		{ label: 'Headline', text: voice.samples.headline },
		{ label: 'Paragraph', text: voice.samples.body },
		{ label: 'Button', text: voice.samples.button }
	]);
	const count = (text: string) => {
		const words = wordCount(text);
		return `${words} ${words === 1 ? 'word' : 'words'}, ${text.length} characters`;
	};
</script>

<div class="grid gap-10 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @4xl:gap-14">
	<figure {lang} class="rounded-xl border border-border bg-card px-6 py-10 text-card-foreground shadow-sm break-inside-avoid @2xl:px-12 @2xl:py-14">
		<p class="eyebrow text-muted-foreground">{name}</p>
		<p class="heading mt-4 max-w-[18ch] text-4xl/[1.08] text-pretty @2xl:text-6xl/[1.04]">{voice.samples.headline}</p>
		<p class="mt-6 max-w-[52ch] text-lg/8 text-pretty text-muted-foreground">{voice.samples.body}</p>
		<div class="mt-8"><Button size="lg" type="button">{voice.samples.button}</Button></div>
		<figcaption class="sr-only">The three sample lines of the voice, set as a headline, a paragraph and a button.</figcaption>
	</figure>

	<dl class="grid content-start">
		{#each lines as { label, text } (label)}
			<div class="border-t border-border py-5 break-inside-avoid">
				<div class="flex items-baseline justify-between gap-3">
					<dt class="eyebrow text-muted-foreground">{label}</dt>
					<CopyButton {text} />
				</div>
				<dd {lang} class="mt-2">
					<p class={['text-pretty', label === 'Headline' ? 'heading text-xl/7' : label === 'Button' ? 'font-medium' : 'text-base/7']}>{text}</p>
					<p class="mt-1.5 font-mono text-xs text-muted-foreground tabular-nums">{count(text)}</p>
				</dd>
			</div>
		{/each}
	</dl>
</div>
