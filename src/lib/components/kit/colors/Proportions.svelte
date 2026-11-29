<script lang="ts">
	import type { Mode, Share } from './sheet.ts';

	/**
	 * How much of a screen each colour takes: one bar per mode, every colour as wide as its share,
	 * then the larger shares in words. The small rest (charts, focus ring, error) is summed up in one line.
	 */
	let { shares }: { shares: Share[] } = $props();
	const MODES: Mode[] = ['light', 'dark'];

	const LISTED = 0.02;
	const listed = $derived(shares.filter((share) => share.share >= LISTED));
	const rest = $derived(shares.filter((share) => share.share < LISTED));
	const percent = (n: number) => `${Math.round(n * 100)}%`;
	const restShare = $derived(rest.reduce((sum, share) => sum + share.share, 0));
</script>

<div class="grid min-w-0 grid-cols-1 gap-5">
	<div class="grid min-w-0 grid-cols-1 gap-2">
		{#each MODES as mode (mode)}
			<!-- minmax(0, 1fr): the bar is as wide as there is room, never as wide as its slivers would like. -->
			<div class="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3">
				<span class="eyebrow text-muted-foreground">{mode}</span>
				<div class="flex h-14 min-w-0 overflow-hidden rounded-lg border border-border [print-color-adjust:exact]" role="img" aria-label="The colours by share of a screen, {mode}">
					{#each shares as share (share.tokens.join())}
						<span
							class="h-full min-w-px"
							style:width="{share.share * 100}%"
							style:background-color={share[mode]}
							title="{share.name}: {percent(share.share)}"
						></span>
					{/each}
				</div>
			</div>
		{/each}
	</div>

	<ul class="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
		{#each listed as share (share.tokens.join())}
			<li class="flex items-start gap-3">
				<span class="mt-0.5 flex shrink-0 overflow-hidden rounded-sm border border-border [print-color-adjust:exact]" aria-hidden="true">
					<span class="size-4" style:background-color={share.light}></span>
					<span class="size-4" style:background-color={share.dark}></span>
				</span>
				<span class="min-w-0">
					<span class="block text-sm"><span class="font-medium tabular-nums">{percent(share.share)}</span> {share.name}</span>
					<span class="block truncate font-mono text-[11px] text-muted-foreground" title={share.tokens.join(', ')}>{share.tokens.join(', ')}</span>
				</span>
			</li>
		{/each}
		{#if rest.length}
			<li class="flex items-start gap-3">
				<span class="mt-0.5 flex shrink-0 overflow-hidden rounded-sm border border-border [print-color-adjust:exact]" aria-hidden="true">
					{#each rest.slice(0, 4) as share (share.tokens.join())}<span class="h-4 w-2" style:background-color={share.light}></span>{/each}
				</span>
				<span class="min-w-0">
					<span class="block text-sm"><span class="font-medium tabular-nums">{percent(restShare)}</span> Small details</span>
					<span class="block font-mono text-[11px] break-words text-muted-foreground">{rest.flatMap((share) => share.tokens).join(', ')}</span>
				</span>
			</li>
		{/if}
	</ul>
</div>
