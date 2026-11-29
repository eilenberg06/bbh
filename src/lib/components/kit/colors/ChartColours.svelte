<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import Theme from '#lib/components/brand/Theme.svelte';
	import type { Look } from '#lib/theme.ts';
	import type { ColourSheet, Mode } from './sheet.ts';

	/**
	 * The five chart colours at work: a grouped bar chart and a ring, in light and in dark, each on
	 * its own background. The numbers only give the bars a shape; the colours are what is shown.
	 */
	let { charts, look }: { charts: ColourSheet['charts']; look: Look } = $props();
	const MODES: Mode[] = ['light', 'dark'];

	// Three groups of five bars, as tall as a share of the plot.
	const GROUPS = [
		[0.82, 0.64, 0.5, 0.38, 0.26],
		[0.66, 0.78, 0.42, 0.52, 0.3],
		[0.9, 0.58, 0.68, 0.32, 0.44]
	];
	const W = 240;
	const H = 120;
	const BAR = 8;
	const GAP = 2;
	const GROUP = 5 * BAR + 4 * GAP;
	const SPACE = (W - 3 * GROUP) / 4;

	// The ring: five arcs of these shares, as dashes on one circle.
	const RING = [0.34, 0.24, 0.18, 0.14, 0.1];
	const R = 15.9155; // a circumference of 100, so a dash length is a share in percent
	const starts = RING.map((_, i) => RING.slice(0, i).reduce((a, b) => a + b, 0));
</script>

<div class="grid gap-4 lg:grid-cols-2">
	{#each MODES as mode (mode)}
		<Theme {look} {mode} class="grid content-start gap-4 rounded-lg border border-border p-4">
			<p class="eyebrow text-muted-foreground">{mode}</p>
			<div class="grid grid-cols-[1fr_auto] items-end gap-4">
				<svg viewBox="0 0 {W} {H + 1}" class="h-auto w-full" role="img" aria-label="A bar chart in the five chart colours, {mode}">
					{#each [0.25, 0.5, 0.75, 1] as line (line)}
						<line x1="0" x2={W} y1={H - line * H} y2={H - line * H} class="stroke-border" stroke-width="0.5" />
					{/each}
					<line x1="0" x2={W} y1={H} y2={H} class="stroke-muted-foreground" stroke-width="0.75" />
					{#each GROUPS as group, g (g)}
						{#each group as value, s (s)}
							<rect
								x={SPACE + g * (GROUP + SPACE) + s * (BAR + GAP)}
								y={H - value * H}
								width={BAR}
								height={value * H}
								rx="1.5"
								style:fill={charts[mode][s].formats.css}
							/>
						{/each}
					{/each}
				</svg>
				<svg viewBox="0 0 42 42" class="size-24 sm:size-28" role="img" aria-label="A ring chart in the five chart colours, {mode}">
					{#each RING as share, i (i)}
						<circle
							cx="21"
							cy="21"
							r={R}
							fill="none"
							stroke-width="6"
							stroke-dasharray="{share * 100 - 0.8} {100 - share * 100 + 0.8}"
							stroke-dashoffset={25 - starts[i] * 100}
							style:stroke={charts[mode][i].formats.css}
						/>
					{/each}
				</svg>
			</div>
			<div class="grid grid-cols-2 gap-1 sm:grid-cols-3">
				{#each charts[mode] as chart (chart.token)}
					<CopyButton text={chart.formats.hex} class="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-accent hover:text-accent-foreground">
						{#snippet children(copied)}
							<span class="size-3.5 shrink-0 rounded-sm [print-color-adjust:exact]" style:background-color={chart.formats.css}></span>
							<span class="min-w-0">
								<span class="block font-mono text-[11px]">{chart.token}</span>
								<span class="block font-mono text-[11px] text-muted-foreground" aria-live="polite">{copied ? 'Copied' : chart.formats.hex}</span>
							</span>
						{/snippet}
					</CopyButton>
				{/each}
			</div>
		</Theme>
	{/each}
</div>
