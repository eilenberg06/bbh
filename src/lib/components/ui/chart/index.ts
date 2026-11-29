// The hand-made charts (bar, line, donut) and their parts, in the chart colours of the theme.
import BarChart from './bar-chart.svelte';
import ChartLegend from './chart-legend.svelte';
import ChartPattern from './chart-pattern.svelte';
import ChartSwatch from './chart-swatch.svelte';
import ChartTable from './chart-table.svelte';
import DonutChart from './donut-chart.svelte';
import LineChart from './line-chart.svelte';

export * from './chart.ts';

export {
	BarChart,
	LineChart,
	DonutChart,
	ChartLegend,
	ChartPattern,
	ChartSwatch,
	ChartTable,
	//
	BarChart as Bar,
	LineChart as Line,
	DonutChart as Donut,
	ChartLegend as Legend
};
