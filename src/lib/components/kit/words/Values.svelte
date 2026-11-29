<script lang="ts">
	import type { Value } from '#lib/brand.ts';

	/**
	 * The values as the page of a strategy document: numbered, the value in the heading face, what
	 * it means in a readable measure, its keywords set small. A real table on wide screens; on a
	 * phone each value becomes a block of its own instead of scrolling sideways.
	 */
	let { values, lang }: { values: Value[]; /** The language the values are written in. */ lang?: string } = $props();
</script>

<table class="block w-full border-collapse text-start @3xl:table">
	<caption class="sr-only">The values, what each means, and its keywords</caption>
	<thead class="hidden @3xl:table-header-group">
		<tr class="eyebrow text-muted-foreground">
			<th class="w-14 pb-3 text-start font-medium" scope="col"><span class="sr-only">Number</span></th>
			<th class="w-[24%] pe-8 pb-3 text-start font-medium" scope="col">Value</th>
			<th class="pe-8 pb-3 text-start font-medium" scope="col">What it means</th>
			<th class="w-[24%] pb-3 text-start font-medium" scope="col">Keywords</th>
		</tr>
	</thead>
	<tbody {lang} class="block @3xl:table-row-group">
		{#each values as { value, meaning, keywords }, i (i)}
			<tr class="block border-t border-border py-5 break-inside-avoid @3xl:table-row @3xl:py-0">
				<td class="block align-baseline font-mono text-xs text-muted-foreground tabular-nums @3xl:table-cell @3xl:py-6">{String(i + 1).padStart(2, '0')}</td>
				<th class="heading mt-1 block pe-8 text-start align-baseline text-2xl/8 @3xl:mt-0 @3xl:table-cell @3xl:py-6" scope="row">{value}</th>
				<td class="mt-2 block max-w-[62ch] pe-8 align-baseline text-base/7 text-pretty @3xl:mt-0 @3xl:table-cell @3xl:py-6">{meaning}</td>
				<td class="mt-3 block align-baseline @3xl:mt-0 @3xl:table-cell @3xl:py-6">
					{#if keywords.length}
						<ul class="flex flex-wrap gap-x-3 gap-y-1 text-sm/6 text-muted-foreground">
							{#each keywords as keyword, j (j)}<li>{keyword}</li>{/each}
						</ul>
					{/if}
				</td>
			</tr>
		{/each}
	</tbody>
</table>
