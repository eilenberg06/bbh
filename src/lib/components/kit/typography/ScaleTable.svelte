<script lang="ts">
	import type { FontSystem } from '#lib/brand.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import { stepCss, styleOfStep, type Scale } from './scale.ts';

	/**
	 * The scale, one row per step, each set in its own size. A whole row is a button: hover or focus
	 * says so, a click or tap copies the step's CSS.
	 */
	let { scale, fonts, copy, sample }: { scale: Scale; fonts: FontSystem; copy: Copy; sample: string } = $props();

	const textOf = (role: string, id: string) => (id === 'code' ? `--font-heading: "${fonts.heading.family}";` : role === 'heading' ? sample : id === 'caption' ? copy.button : copy.body);
	const size = (min: number, max: number) => (min < max ? `${min}–${max} px` : `${max} px`);
</script>

<ul class="grid">
	{#each scale.steps as step (step.id)}
		<li class="border-t border-border first:border-t-0">
			<CopyButton text={stepCss(step, fonts)} class="group grid w-full gap-x-6 gap-y-2 rounded-md px-2 py-4 transition-colors outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:grid-cols-[11rem_1fr] sm:items-baseline">
				{#snippet children(copied)}
					<span class="grid gap-0.5">
						<span class="flex items-baseline justify-between gap-2 sm:block">
							<span class="text-sm font-medium">{step.name}</span>
							<span
								class={[
									'no-print text-xs transition-opacity sm:block',
									copied ? 'text-primary opacity-100' : 'text-muted-foreground opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100'
								]}
								aria-live="polite">{copied ? 'Copied CSS' : 'Copy CSS'}</span
							>
						</span>
						<span class="font-mono text-xs text-muted-foreground">
							{size(step.minPx, step.px)} · {step.lineHeight} · {step.weight}{step.tracking ? ` · ${step.tracking}em` : ''}
						</span>
						<span class="text-xs text-muted-foreground">{step.use}</span>
					</span>
					<span class={['block min-w-0 break-words', step.role === 'heading' ? 'line-clamp-3' : 'line-clamp-2']} style={styleOfStep(step)}>
						{textOf(step.role, step.id)}
					</span>
				{/snippet}
			</CopyButton>
		</li>
	{/each}
</ul>
