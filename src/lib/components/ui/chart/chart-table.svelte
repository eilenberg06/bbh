<script lang="ts">
	/*
	 * A chart's numbers as a table. Always there for a screen reader; shown on the page with
	 * `visible`, for anyone who wants to read the values rather than estimate them.
	 */
	import * as Table from '#lib/components/ui/table/index.ts';

	let {
		caption,
		head,
		rows,
		visible = false
	}: {
		caption: string;
		/** The column heads; the first column holds each row's name. */
		head: string[];
		/** Each row as text, already formatted, the name first. */
		rows: string[][];
		visible?: boolean;
	} = $props();
</script>

{#if visible}
	<Table.Root label={caption}>
		<Table.Caption class="mt-2 text-start">{caption}</Table.Caption>
		<Table.Header>
			<Table.Row class="hover:bg-transparent">
				{#each head as text, i (i)}
					<Table.Head scope="col" class={i ? 'text-end' : ''}>{text}</Table.Head>
				{/each}
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each rows as row, r (r)}
				<Table.Row>
					{#each row as text, i (i)}
						{#if i}
							<Table.Cell class="text-end tabular-nums">{text}</Table.Cell>
						{:else}
							<Table.Head scope="row" class="h-auto font-normal">{text}</Table.Head>
						{/if}
					{/each}
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
{:else}
	<!--
		Not the scrolling table: hidden, it would still be a stop for the keyboard. Hidden by a box
		around it, since a table grows to its content whatever width it is given.
	-->
	<div class="sr-only">
		<table>
			<caption>{caption}</caption>
			<thead>
				<tr>{#each head as text, i (i)}<th scope="col">{text}</th>{/each}</tr>
			</thead>
			<tbody>
				{#each rows as row, r (r)}
					<tr>
						{#each row as text, i (i)}
							{#if i}<td>{text}</td>{:else}<th scope="row">{text}</th>{/if}
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}
