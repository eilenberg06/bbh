<script lang="ts">
	/*
	 * A donut chart, hand-made in SVG: one slice per part, each in its chart colour and its own
	 * fill pattern, with thin gaps in the background colour between them. The middle says the
	 * whole, or the slice being read; the key beside it gives every slice its value and share, so
	 * nothing depends on telling the colours apart.
	 */
	import { cn } from '#lib/utils.ts';
	import { arcPath, describeSlice, percent, plain, slicesOf, type Format, type Slice } from './chart.ts';
	import ChartFrame from './chart-frame.svelte';
	import ChartLegend from './chart-legend.svelte';
	import ChartPattern from './chart-pattern.svelte';
	import ChartTable from './chart-table.svelte';

	let {
		data,
		label,
		total: totalLabel = 'In all',
		format = plain,
		table = false,
		nameLabel = 'Part',
		valueLabel = 'Value',
		class: className
	}: {
		data: Slice[];
		/** What the chart shows ("Where orders came from"). */
		label: string;
		/** The word under the whole in the middle ("Orders"). */
		total?: string;
		format?: Format;
		/** Shows the numbers as a table under the chart (it is always there for screen readers). */
		table?: boolean;
		/** The heads of the table's first two columns. */
		nameLabel?: string;
		valueLabel?: string;
		class?: string;
	} = $props();
	const uid = $props.id();

	let active = $state<number | null>(null);

	const slices = $derived(slicesOf(data));
	const sum = $derived(slices.reduce((a, slice) => a + slice.value, 0));
	const SIZE = 200;
	const C = SIZE / 2;
	const OUTER = 96;
	const INNER = 62;
</script>

<div class={cn('@container grid min-w-0 gap-4', className)}>
	<div class="grid grid-cols-1 items-center gap-5 @sm:grid-cols-[auto_minmax(0,1fr)]">
		<ChartFrame {label} count={data.length} bind:active announce={(i) => describeSlice(slices[i], format)} class="justify-self-center">
			<svg viewBox="0 0 {SIZE} {SIZE}" class="block size-44 @md:size-52" aria-hidden="true">
				<defs>
					{#each slices as _, i (i)}<ChartPattern id="{uid}-{i}" index={i} />{/each}
				</defs>
				{#if sum > 0}
					{#each slices as slice, i (i)}
						<!-- Only for the pointer: the drawing is hidden from screen readers, the frame takes the keyboard. -->
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<path
							d={arcPath(C, C, active === i ? INNER - 2 : INNER, active === i ? OUTER + 3 : OUTER, slice.start, slice.end)}
							fill="url(#{uid}-{i})"
							class={['stroke-background transition-opacity motion-reduce:transition-none', active !== null && active !== i && 'opacity-40']}
							stroke-width={slices.length > 1 ? 2 : 0}
							stroke-linejoin="round"
							onpointerenter={() => (active = i)}
							onpointerleave={() => (active = null)}
						/>
					{/each}
				{:else}
					<path d={arcPath(C, C, INNER, OUTER, 0, 1)} class="fill-muted" />
				{/if}
				{#if active === null}
					<text x={C} y={C - 4} text-anchor="middle" class="heading fill-foreground text-[28px] tabular-nums">{format(sum)}</text>
					<text x={C} y={C + 18} text-anchor="middle" class="fill-muted-foreground text-xs">{sum > 0 ? totalLabel : 'Nothing yet'}</text>
				{:else}
					<text x={C} y={C - 4} text-anchor="middle" class="heading fill-foreground text-[28px] tabular-nums">{percent(slices[active].share)}</text>
					<text x={C} y={C + 18} text-anchor="middle" class="fill-muted-foreground text-xs">{slices[active].label}</text>
				{/if}
			</svg>
		</ChartFrame>

		<ChartLegend
			class="grid gap-2 @sm:grid-cols-1"
			{active}
			items={slices.map((slice, index) => ({ label: slice.label, index, value: `${format(slice.value)} · ${percent(slice.share)}` }))}
		/>
	</div>
	<ChartTable
		caption={label}
		visible={table}
		head={[nameLabel, valueLabel, 'Share']}
		rows={slices.map((slice) => [slice.label, format(slice.value), percent(slice.share)])}
	/>
</div>
