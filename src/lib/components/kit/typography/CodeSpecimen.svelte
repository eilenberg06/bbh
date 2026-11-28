<script lang="ts">
	import type { FontSystem } from '#lib/brand.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { CODE_GLYPHS, stackOf, weightName } from './faces.ts';
	import { stepCss, styleOfStep, type Scale } from './scale.ts';

	/**
	 * The monospace at work: a block of the brand's own type tokens as code, a value inline in a
	 * sentence, and the characters code must keep apart.
	 */
	let { fonts, scale }: { fonts: FontSystem; scale: Scale } = $props();

	const code = $derived(scale.steps.find((step) => step.id === 'code')!);
	const body = $derived(scale.steps.find((step) => step.id === 'body')!);
	const h1 = $derived(scale.steps.find((step) => step.id === 'h1')!);
	const block = $derived(
		[
			':root {',
			`\t--font-heading: ${stackOf(fonts.heading)};`,
			`\t--font-sans: ${stackOf(fonts.body)};`,
			`\t--font-mono: ${stackOf(fonts.mono)};`,
			'}',
			'',
			stepCss(h1, fonts)
		].join('\n')
	);
</script>

<div class="grid min-w-0 gap-6 [&>*]:min-w-0">
	<div class="relative rounded-lg border-(length:--border-width) border-border bg-muted text-foreground">
		<div class="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
			<span class="font-mono text-xs text-muted-foreground">typography.css</span>
			<CopyButton text={block} />
		</div>
		<pre class="overflow-x-auto p-4" style={styleOfStep(code)}><code>{block}</code></pre>
	</div>

	<p class="max-w-[65ch]" style={styleOfStep(body)}>
		Headings take their face from <code class="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.875em]">--font-heading</code>, text from
		<code class="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.875em]">--font-sans</code>; inline code sits a little smaller than the text around
		it, at 0.875em, so it does not look louder.
	</p>

	<div class="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
		<!-- Ligatures off: a ligature would hide the very pairs this line is there to tell apart. -->
		<p class="font-mono text-2xl/snug wrap-anywhere" style="font-variant-ligatures:none">{CODE_GLYPHS}</p>
		<ul class="flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm">
			{#each fonts.mono.weights as weight (weight)}
				<li style="font-weight:{weight}">{weight} {weightName(weight)}</li>
			{/each}
		</ul>
	</div>
</div>
