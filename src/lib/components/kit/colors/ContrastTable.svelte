<script lang="ts">
	import Theme from '#lib/components/brand/Theme.svelte';
	import type { Look } from '#lib/theme.ts';
	import type { Level, Mode, Pair } from './sheet.ts';

	/**
	 * Which text goes on which background, measured: each pair set in its own colours with the
	 * brand's words, the ratio, and what that ratio allows. Light and dark each in their own mode.
	 */
	let { pairs, look, sample }: { pairs: Record<Mode, Pair[]>; look: Look; sample: string } = $props();
	const MODES: Mode[] = ['light', 'dark'];

	const VERDICT: Record<Level, string> = {
		AAA: 'AAA: any text',
		AA: 'AA: any text',
		large: 'Large text only',
		fail: 'Too low for text'
	};
	const passes = (pair: Pair) => pair.level === 'AA' || pair.level === 'AAA' || (pair.largeOnly && pair.level === 'large');
	const verdict = (pair: Pair) =>
		pair.largeOnly ? (pair.level === 'fail' ? 'Too low for a shape' : 'Enough for a shape') : VERDICT[pair.level];
	// Text on the error colour is white in light and the page colour in dark, as the button sets it.
	const name = (token: string, mode: Mode) => (token === 'white' ? (mode === 'light' ? 'white' : '--background') : `--${token}`);
	const words = $derived(sample.length > 28 ? `${sample.slice(0, Math.max(sample.lastIndexOf(' ', 28), 14))}…` : sample);
</script>

<div class="grid gap-4 lg:grid-cols-2">
	{#each MODES as mode (mode)}
		{@const ok = pairs[mode].filter(passes).length}
		<Theme {look} {mode} class="grid content-start gap-3 rounded-lg border border-border p-3 sm:p-4">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<p class="eyebrow text-muted-foreground">{mode}</p>
				<p class="text-sm text-muted-foreground">{ok} of {pairs[mode].length} pass</p>
			</div>
			<ul class="grid gap-2">
				{#each pairs[mode] as pair (pair.text + pair.on)}
					<li class="grid grid-cols-[5.5rem_1fr] items-center gap-3 sm:grid-cols-[9rem_1fr_auto]">
						<span
							class="flex h-12 items-center overflow-hidden rounded-md border border-border px-2.5 [print-color-adjust:exact]"
							style:background-color={pair.onCss}
							style:color={pair.textCss}
						>
							{#if pair.largeOnly}
								<span class="size-6 rounded-sm border-[3px]" style:border-color={pair.textCss} aria-hidden="true"></span>
							{:else}
								<span class="truncate text-sm font-medium"><span class="text-lg">Aa</span><span class="ms-1.5 hidden sm:inline">{words}</span></span>
							{/if}
						</span>
						<span class="min-w-0">
							<span class="block text-sm">{pair.use}</span>
							<span class="block truncate font-mono text-[11px] text-muted-foreground">{name(pair.text, mode)} on {name(pair.on, mode)}</span>
						</span>
						<span class="col-start-2 flex items-baseline gap-2 sm:col-start-auto sm:block sm:text-end">
							<span class="block font-mono text-sm tabular-nums">{pair.ratio.toFixed(2)} : 1</span>
							<span class={['block text-xs', passes(pair) ? 'text-muted-foreground' : 'font-medium text-foreground']}>
								{#if !passes(pair)}<span aria-hidden="true">✕ </span>{/if}{verdict(pair)}
							</span>
						</span>
					</li>
				{/each}
			</ul>
		</Theme>
	{/each}
</div>
