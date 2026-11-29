<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import type { TypeRule } from './rules.ts';
	import { styleOfStep, type Scale } from './scale.ts';

	/**
	 * The rules for setting type, each with its CSS to copy where there is one. Line length is shown
	 * as well as said: the same paragraph at the right measure and at one far too wide.
	 */
	let { rules, scale, copy }: { rules: TypeRule[]; scale: Scale; copy: Copy } = $props();

	const body = $derived(scale.steps.find((step) => step.id === 'body')!);
	const measure = $derived(rules.find((rule) => rule.id === 'measure'));
	const rest = $derived(rules.filter((rule) => rule.id !== 'measure'));
</script>

<div class="grid gap-6">
	{#if measure}
		<div class="rounded-lg border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div class="max-w-[60ch]">
					<h3 class="heading text-xl/tight">{measure.title}</h3>
					<p class="mt-1.5 text-sm text-muted-foreground">{measure.text}</p>
				</div>
				{#if measure.css}<CopyButton text={measure.css} label="Copy CSS" />{/if}
			</div>
			<div class="mt-5 grid gap-5">
				<figure class="grid gap-1.5">
					<figcaption class="eyebrow text-muted-foreground">Right: 65 characters</figcaption>
					<p class="max-w-[65ch] border-r-2 border-dashed border-primary pr-3" style={styleOfStep(body)}>{copy.body}</p>
				</figure>
				<figure class="hidden gap-1.5 lg:grid">
					<figcaption class="eyebrow text-muted-foreground">Too wide: the eye loses the line</figcaption>
					<p class="max-w-[120ch] text-muted-foreground" style={styleOfStep(body)}>{copy.body} {copy.body}</p>
				</figure>
				<figure class="grid gap-1.5">
					<figcaption class="eyebrow text-muted-foreground">Too narrow: a break every few words</figcaption>
					<p class="max-w-[24ch] text-muted-foreground" style={styleOfStep(body)}>{copy.body}</p>
				</figure>
			</div>
		</div>
	{/if}

	<ul class="grid gap-4 md:grid-cols-2">
		{#each rest as rule (rule.id)}
			<li class="grid content-start gap-2 rounded-lg border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm break-inside-avoid">
				<h3 class="heading text-lg/tight">{rule.title}</h3>
				<p class="text-sm/6 text-muted-foreground">{rule.text}</p>
				{#if rule.css}
					<div class="mt-1 flex flex-wrap items-center gap-2">
						<code class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs whitespace-pre-wrap">{rule.css}</code>
						<CopyButton text={rule.css} label="Copy CSS" />
					</div>
				{/if}
			</li>
		{/each}
	</ul>
</div>
