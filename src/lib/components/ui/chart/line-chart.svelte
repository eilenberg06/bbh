<script lang="ts">
	/*
	 * A line chart, hand-made in SVG: one line per series over the categories, each in its chart
	 * colour, its own dash and its own marker shape at every point, and named at its end where
	 * there is room (in the key below otherwise). Values below zero are drawn as zero.
	 */
	import { cn } from '#lib/utils.ts';
	import {
		colourOf,
		dashOf,
		describeRow,
		highest,
		markerOf,
		markerPath,
		niceScale,
		plain,
		spread,
		valueOf,
		type ChartSeries,
		type Datum,
		type Format
	} from './chart.ts';
	import ChartFrame from './chart-frame.svelte';
	import ChartLegend from './chart-legend.svelte';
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
		area = false,
		xLabel,
		class: className
	}: {
		data: Datum[];
		/** The key of each row's category ("week"). */
		x: string;
		series: ChartSeries[];
		/** What the chart shows ("Visitors per week"). */
		label: string;
		format?: Format;
		/** The height of the drawing, in pixels. */
		height?: number;
		/** Shows the numbers as a table under the chart (it is always there for screen readers). */
		table?: boolean;
		/** A faint fill under the first line, for a chart of one series. */
		area?: boolean;
		/** The name of the category column in the table ("Week"). */
		xLabel?: string;
		class?: string;
	} = $props();
	const uid = $props.id();

	let width = $state(0);
	let active = $state<number | null>(null);

	const CHAR = 7;
	const TOP = 14;
	const BOTTOM = 26;

	const W = $derived(width || 480);
	const scale = $derived(niceScale(highest(data, series)));
	const left = $derived(Math.max(...scale.ticks.map((tick) => format(tick).length)) * CHAR + 10);
	// The names at the ends of the lines need room on the right; on a narrow chart the key does it.
	const nameRoom = $derived(Math.max(0, ...series.map((s) => s.label.length)) * CHAR + 14);
	const named = $derived(series.length > 1 && W - left - nameRoom >= 260);
	const right = $derived(named ? nameRoom : 10);
	const plotW = $derived(Math.max(1, W - left - right));
	const plotH = $derived(Math.max(1, height - TOP - BOTTOM));
	const band = $derived(plotW / Math.max(1, data.length));
	const px = (i: number) => left + (i + 0.5) * band;
	const y = (value: number) => TOP + plotH - (value / scale.top) * plotH;
	const every = $derived(Math.max(1, Math.ceil((Math.max(0, ...data.map((row) => String(row[x]).length)) * CHAR + 8) / band)));

	const lines = $derived(
		series.map((s) => data.map((row, i) => `${i ? 'L' : 'M'}${px(i).toFixed(2)},${y(valueOf(row, s.key)).toFixed(2)}`).join(''))
	);
	const areaPath = $derived(
		area && data.length && series.length ? `${lines[0]}L${px(data.length - 1).toFixed(2)},${TOP + plotH}L${px(0).toFixed(2)},${TOP + plotH}Z` : ''
	);
	const ends = $derived(
		data.length ? spread(series.map((s) => y(valueOf(data[data.length - 1], s.key))), 15, TOP, TOP + plotH) : []
	);
	// Markers are left out where the points are too close to be told apart.
	const markers = $derived(band >= 14);

	const indexAt = (at: number) => {
		const i = Math.floor(((at / (width || W)) * W - left) / band);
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
		anchor={px}
		announce={(i) => describeRow(data[i], x, series, format)}
	>
		<svg viewBox="0 0 {W} {height}" class="block h-auto w-full overflow-visible text-xs" aria-hidden="true">
			<defs>
				<linearGradient id="{uid}-area" x1="0" x2="0" y1="0" y2="1">
					<stop offset="0" style:stop-color={colourOf(0)} stop-opacity="0.28" />
					<stop offset="1" style:stop-color={colourOf(0)} stop-opacity="0" />
				</linearGradient>
			</defs>
			<!-- Without data only the base line: numbers on an axis of nothing would be made up. -->
			{#each data.length ? scale.ticks : [0] as tick (tick)}
				<line x1={left} x2={W - right + 4} y1={y(tick)} y2={y(tick)} class={tick ? 'stroke-border' : 'stroke-muted-foreground'} stroke-width={tick ? 1 : 1.25} stroke-dasharray={tick ? '3 3' : undefined} />
				{#if data.length}<text x={left - 8} y={y(tick)} dy="0.35em" text-anchor="end" class="fill-muted-foreground tabular-nums">{format(tick)}</text>{/if}
			{/each}
			{#each data as row, i (i)}
				{#if i % every === 0}
					<text x={px(i)} y={height - 6} text-anchor="middle" class="fill-muted-foreground">{row[x]}</text>
				{/if}
			{/each}
			{#if active !== null}
				<line x1={px(active)} x2={px(active)} y1={TOP} y2={TOP + plotH} class="stroke-muted-foreground" stroke-width="1" />
			{/if}
			{#if areaPath}<path d={areaPath} fill="url(#{uid}-area)" />{/if}
			{#each series as s, k (s.key)}
				<path d={lines[k]} fill="none" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray={dashOf(k)} style:stroke={colourOf(k)} />
				{#each data as row, i (i)}
					{#if markers || active === i}
						<path
							d={markerPath(markerOf(k), px(i), y(valueOf(row, s.key)), active === i ? 5 : 3.6)}
							class="stroke-background"
							stroke-width="1.5"
							style:fill={colourOf(k)}
						/>
					{/if}
				{/each}
				{#if named && data.length}
					<text x={W - right + 10} y={ends[k]} dy="0.35em" class="fill-foreground font-medium">{s.label}</text>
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
						<ChartSwatch index={k} kind="line" class="h-3 w-6" />
						<span class="text-muted-foreground">{s.label}</span>
						<span class="ms-auto ps-3 font-medium tabular-nums">{format(valueOf(data[i], s.key))}</span>
					</li>
				{/each}
			</ul>
		{/snippet}
	</ChartFrame>

	{#if series.length > 1}
		<ChartLegend kind="line" items={series.map((s, index) => ({ label: s.label, index }))} />
	{/if}
	<ChartTable
		caption={label}
		visible={table}
		head={[xLabel ?? x, ...series.map((s) => s.label)]}
		rows={data.map((row) => [String(row[x]), ...series.map((s) => format(valueOf(row, s.key)))])}
	/>
</div>
