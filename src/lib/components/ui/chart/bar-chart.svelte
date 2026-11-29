<script lang="ts">
	/*
	 * A bar chart, hand-made in SVG: one group of bars per category, one bar per series, each
	 * series in its chart colour and its own fill pattern. The value is written on a bar where it
	 * fits; the panel, the live region and the table give it everywhere else. Values below zero
	 * are drawn as zero.
	 */
	import { cn } from '#lib/utils.ts';
	import { describeRow, highest, niceScale, plain, valueOf, type ChartSeries, type Datum, type Format } from './chart.ts';
	import ChartFrame from './chart-frame.svelte';
	import ChartLegend from './chart-legend.svelte';
	import ChartPattern from './chart-pattern.svelte';
	import ChartSwatch from './chart-swatch.svelte';
	import ChartTable from './chart-table.svelte';

	let {
		data,
		x,
		series,
		label,
		format = plain,
		height = 240,
		table = false,
		xLabel,
		class: className
	}: {
		data: Datum[];
		/** The key of each row's category ("month"). */
		x: string;
		series: ChartSeries[];
		/** What the chart shows ("Orders per month, by channel"). */
		label: string;
		format?: Format;
		/** The height of the drawing, in pixels. */
		height?: number;
		/** Shows the numbers as a table under the chart (it is always there for screen readers). */
		table?: boolean;
		/** The name of the category column in the table ("Month"). */
		xLabel?: string;
		class?: string;
	} = $props();
	const uid = $props.id();

	let width = $state(0);
	let active = $state<number | null>(null);

	// Text is set at about 7 px a character at 12 px: enough to keep labels from touching.
	const CHAR = 7;
	const TOP = 18;
	const BOTTOM = 26;

	const W = $derived(width || 480);
	const scale = $derived(niceScale(highest(data, series)));
	const left = $derived(Math.max(...scale.ticks.map((tick) => format(tick).length)) * CHAR + 10);
	const plotW = $derived(Math.max(1, W - left - 2));
	const plotH = $derived(Math.max(1, height - TOP - BOTTOM));
	const band = $derived(plotW / Math.max(1, data.length));
	const group = $derived(band * (series.length > 1 ? 0.78 : 0.56));
	const gap = $derived(series.length > 1 ? Math.min(3, group * 0.05) : 0);
	const bar = $derived(Math.max(1, (group - gap * (series.length - 1)) / Math.max(1, series.length)));
	const y = (value: number) => TOP + plotH - (value / scale.top) * plotH;

	const longest = $derived(Math.max(0, ...data.flatMap((row) => series.map((s) => format(valueOf(row, s.key)).length))));
	const valuesFit = $derived(longest * 6 + 2 <= bar + gap);
	// Every n-th category's name, so the names on the axis do not run into each other.
	const every = $derived(Math.max(1, Math.ceil((Math.max(0, ...data.map((row) => String(row[x]).length)) * CHAR + 8) / band)));

	const barX = (i: number, s: number) => left + i * band + (band - group) / 2 + s * (bar + gap);
	// The corners follow the brand, but never more than half a bar.
	const corner = $derived(`min(calc(var(--radius) * 0.4), ${bar / 2}px)`);

	const indexAt = (px: number) => {
		const i = Math.floor(((px / (width || W)) * W - left) / band);
		return i >= 0 && i < data.length ? i : null;
	};
</script>

<div class={cn('grid min-w-0 gap-3', className)}>
	<ChartFrame
		{label}
		count={data.length}
		bind:active
		bind:width
		{indexAt}
		anchor={(i) => left + (i + 0.5) * band}
		announce={(i) => describeRow(data[i], x, series, format)}
	>
		<svg viewBox="0 0 {W} {height}" class="block h-auto w-full overflow-visible text-xs" aria-hidden="true">
			<defs>
				{#each series as _, s (s)}<ChartPattern id="{uid}-{s}" index={s} />{/each}
			</defs>
			<!-- Without data only the base line: numbers on an axis of nothing would be made up. -->
			{#each data.length ? scale.ticks : [0] as tick (tick)}
				<line x1={left} x2={W} y1={y(tick)} y2={y(tick)} class={tick ? 'stroke-border' : 'stroke-muted-foreground'} stroke-width={tick ? 1 : 1.25} stroke-dasharray={tick ? '3 3' : undefined} />
				{#if data.length}<text x={left - 8} y={y(tick)} dy="0.35em" text-anchor="end" class="fill-muted-foreground tabular-nums">{format(tick)}</text>{/if}
			{/each}
			{#if active !== null}
				<rect x={left + active * band} y={TOP} width={band} height={plotH} class="fill-muted" opacity="0.6" />
			{/if}
			{#each data as row, i (i)}
				<g class={['transition-opacity motion-reduce:transition-none', active !== null && active !== i && 'opacity-40']}>
					{#each series as s, k (s.key)}
						{@const value = valueOf(row, s.key)}
						{#if value > 0}
							<rect x={barX(i, k)} y={y(value)} width={bar} height={TOP + plotH - y(value)} fill="url(#{uid}-{k})" style:rx={corner} />
						{/if}
						{#if valuesFit}
							<text x={barX(i, k) + bar / 2} y={y(value) - 5} text-anchor="middle" class="fill-foreground text-[10px] tabular-nums">{format(value)}</text>
						{/if}
					{/each}
				</g>
				{#if i % every === 0}
					<text x={left + (i + 0.5) * band} y={height - 6} text-anchor="middle" class="fill-muted-foreground">{row[x]}</text>
				{/if}
			{/each}
			{#if !data.length}
				<text x={left + plotW / 2} y={TOP + plotH / 2} text-anchor="middle" class="fill-muted-foreground text-sm">Nothing to show yet</text>
			{/if}
		</svg>

		{#snippet tooltip(i)}
			<p class="font-medium">{data[i][x]}</p>
			<ul class="mt-1 grid gap-0.5">
				{#each series as s, k (s.key)}
					<li class="flex items-center gap-2">
						<ChartSwatch index={k} class="size-3" />
						<span class="text-muted-foreground">{s.label}</span>
						<span class="ms-auto ps-3 font-medium tabular-nums">{format(valueOf(data[i], s.key))}</span>
					</li>
				{/each}
			</ul>
		{/snippet}
	</ChartFrame>

	{#if series.length > 1}
		<ChartLegend items={series.map((s, index) => ({ label: s.label, index }))} />
	{/if}
	<ChartTable
		caption={label}
		visible={table}
		head={[xLabel ?? x, ...series.map((s) => s.label)]}
		rows={data.map((row) => [String(row[x]), ...series.map((s) => format(valueOf(row, s.key)))])}
	/>
</div>
