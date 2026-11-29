<script lang="ts">
	import { TOKENS, type Token, type Tokens } from '#lib/brand.ts';

	/** The colour roles of one mode, each named by its token. `detail` adds the full list of values. */
	let { tokens, detail = false }: { tokens: Tokens; detail?: boolean } = $props();

	// Fills that carry text, each with the role its text is set in.
	const FILLS: [Token, Token | null][] = [
		['primary', 'primary-foreground'],
		['secondary', 'secondary-foreground'],
		['accent', 'accent-foreground'],
		['muted', 'muted-foreground'],
		['background', 'foreground'],
		['card', 'card-foreground'],
		['popover', 'popover-foreground'],
		// shadcn sets white text on the error colour; there is no token for it.
		['destructive', null]
	];
	const LINES: Token[] = ['border', 'input', 'ring'];
	const CHARTS: Token[] = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'];
</script>

<div class="grid gap-2">
	<div class="grid grid-cols-2 gap-1.5 @sm:grid-cols-4">
		{#each FILLS as [fill, text] (fill)}
			<div
				class="flex h-16 min-w-0 flex-col justify-between rounded-md border border-border p-2"
				style:background-color={tokens[fill]}
				style:color={text ? tokens[text] : '#fff'}
			>
				<span class="text-base leading-none font-medium">Aa</span>
				<span class="truncate font-mono text-[10px] leading-none">{fill}</span>
			</div>
		{/each}
	</div>
	<div class="grid gap-1.5 @xs:grid-cols-[3fr_5fr]">
		<div class="grid grid-cols-3 gap-1.5">
			{#each LINES as token (token)}
				<div class="min-w-0">
					<div class="h-6 rounded-md border border-border bg-background" style:border-color={tokens[token]} style:border-width="2px"></div>
					<span class="mt-1 block truncate font-mono text-[10px] leading-none text-muted-foreground">{token}</span>
				</div>
			{/each}
		</div>
		<div class="min-w-0">
			<div class="flex h-6 overflow-hidden rounded-md">
				{#each CHARTS as token (token)}
					<div class="flex-1" style:background-color={tokens[token]} title={token}></div>
				{/each}
			</div>
			<span class="mt-1 block truncate font-mono text-[10px] leading-none text-muted-foreground">chart-1 to chart-5</span>
		</div>
	</div>

	{#if detail}
		<dl class="mt-2 grid gap-x-6 @2xl:grid-cols-2">
			{#each TOKENS as token (token)}
				<!-- A long token name and its value do not fit one line on a phone: the value then moves below. -->
				<div class="flex min-w-0 flex-wrap items-center gap-x-2 border-t border-border py-1.5">
					<span class="size-4 shrink-0 rounded-full border border-border" style:background-color={tokens[token]}></span>
					<dt class="font-mono text-[11px]">{token}</dt>
					<dd class="ms-auto font-mono text-[11px] text-muted-foreground">{tokens[token]}</dd>
				</div>
			{/each}
		</dl>
	{/if}
</div>
