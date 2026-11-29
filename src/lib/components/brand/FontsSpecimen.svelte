<script lang="ts">
	import type { FontFace, FontSystem } from '#lib/brand.ts';
	import { FONT_SYSTEMS } from '#lib/presets.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Copy } from './kit.ts';

	/**
	 * A font system at work: a heading, a paragraph, interface text and mono, then the three faces,
	 * each with where it loads from. A face read from a brand's material may not be on Google Fonts:
	 * it loads from the brand's own files, or only where it is installed, and the page says so.
	 * The presets are all on Google Fonts and say nothing about it.
	 */
	let { fonts, copy }: { fonts: FontSystem; copy: Copy } = $props();

	const isPreset = $derived(FONT_SYSTEMS.some((preset) => preset.id === fonts.id));
	const loadsFrom = (face: FontFace) =>
		face.source === 'files' ? 'Own font files' : face.source === 'system' ? 'Installed only, not loaded' : 'Google Fonts';

	const faces = $derived([
		{ role: 'Heading', face: fonts.heading, set: 'heading' },
		{ role: 'Body', face: fonts.body, set: 'font-sans' },
		{ role: 'Mono', face: fonts.mono, set: 'font-mono' }
	]);
</script>

<div class="grid gap-6">
	<p class="heading text-4xl/[1.08] @xl:text-5xl/[1.05] @3xl:text-6xl/[1.02]">{copy.headline}</p>
	<p class="max-w-[62ch] text-base/7 text-pretty @xl:text-lg/8">{copy.body}</p>
	<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
		<Button>{copy.button}</Button>
		<Button variant="outline" size="icon" aria-label={copy.button}>→</Button>
		<span class="text-sm text-muted-foreground">Small text, 14 px</span>
	</div>
	<p class="font-mono text-sm break-words text-muted-foreground">0123456789 &#123; a =&gt; b &#125; != &lt;= 1Il|O0</p>

	<dl class="grid grid-cols-3 gap-4 border-t border-border pt-4">
		{#each faces as { role, face, set } (role)}
			<div class="min-w-0">
				<dt class="eyebrow text-muted-foreground">{role}</dt>
				<dd class="mt-2">
					<span class="{set} block text-4xl leading-none">Aa</span>
					<span class="mt-2 block text-sm leading-tight font-medium">{face.family}</span>
					<span class="mt-0.5 block font-mono text-[11px] text-muted-foreground">{face.weights.join(' ')}</span>
					{#if !isPreset}
						<span class={['mt-0.5 block text-[11px] leading-tight', face.source === 'system' ? 'text-destructive' : 'text-muted-foreground']}>
							{loadsFrom(face)}
						</span>
					{/if}
				</dd>
			</div>
		{/each}
	</dl>
</div>
