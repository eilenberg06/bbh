<script lang="ts">
	import type { Value } from '#lib/brand.ts';

	/**
	 * The values as a page from a strategy document: thin rules, small column labels. A real table
	 * on wide screens; on a phone each value becomes a block of its own instead of scrolling sideways.
	 */
	let { values }: { values: Value[] } = $props();
</script>

<table class="block w-full border-collapse text-left @2xl:table">
	<thead class="hidden @2xl:table-header-group">
		<tr class="eyebrow text-muted-foreground">
			<th class="w-10 pb-3 font-medium" scope="col"><span class="sr-only">Number</span></th>
			<th class="w-[22%] pe-6 pb-3 font-medium" scope="col">Value</th>
			<th class="pe-6 pb-3 font-medium" scope="col">What it means</th>
			<th class="w-[26%] pb-3 font-medium" scope="col">Keywords</th>
		</tr>
	</thead>
	<tbody class="block @2xl:table-row-group">
		{#each values as { value, meaning, keywords }, i (value)}
			<tr class="block border-t border-border py-4 align-baseline @2xl:table-row @2xl:py-0">
				<td class="block font-mono text-[11px] text-muted-foreground @2xl:table-cell @2xl:py-4">{String(i + 1).padStart(2, '0')}</td>
				<th class="heading block pe-6 text-xl/7 @2xl:table-cell @2xl:py-4" scope="row">{value}</th>
				<td class="mt-1 block pe-6 text-[15px]/6 text-pretty @2xl:mt-0 @2xl:table-cell @2xl:py-4">{meaning}</td>
				<td class="mt-2 block text-sm/6 text-muted-foreground @2xl:mt-0 @2xl:table-cell @2xl:py-4">{keywords.join(' · ')}</td>
			</tr>
		{/each}
	</tbody>
</table>
