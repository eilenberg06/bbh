<script lang="ts">
	import type { Palette } from '#lib/brand.ts';
	import type { Look } from '#lib/theme.ts';
	import type { Copy, Mode } from './kit.ts';
	import MiniUI from './MiniUI.svelte';
	import Swatches from './Swatches.svelte';
	import Theme from './Theme.svelte';

	/**
	 * A palette in light and in dark, whatever the page is set to: the roles as swatches and a small
	 * interface in them, then what the server changed to keep text readable.
	 */
	let {
		look,
		palette,
		name,
		copy,
		detail = false
	}: { look: Look; palette: Palette; name: string; copy: Copy; detail?: boolean } = $props();

	const modes: Mode[] = ['light', 'dark'];
	const passed = $derived(palette.checks.filter((check) => check.pass).length);
	const failed = $derived(palette.checks.filter((check) => !check.pass));
	const lowest = $derived(palette.checks.length ? Math.min(...palette.checks.map((check) => check.ratio)) : undefined);
	const DISTANCE = { close: 'close to the category', between: 'between close and apart', apart: 'apart from the category' };
</script>

<div class="grid gap-4">
	<div class="text-sm text-muted-foreground">
		<p class="flex items-center gap-1.5 font-mono text-xs text-foreground">
			<span class="size-3 rounded-full border border-border" style:background-color={palette.recipe.anchor}></span>
			{palette.recipe.anchor.toUpperCase()}
		</p>
		<p class="mt-1">{palette.recipe.harmony} · {palette.recipe.neutral} greys · {DISTANCE[palette.recipe.distance]}</p>
	</div>

	<div class={['grid gap-3', detail && '@4xl:grid-cols-2']}>
		{#each modes as mode (mode)}
			<Theme look={{ ...look, colors: palette }} {mode} class="@container grid content-start gap-3 rounded-lg border border-border p-3">
				<p class="eyebrow text-muted-foreground">{mode}</p>
				<Swatches tokens={palette[mode]} {detail} />
				<MiniUI {name} {copy} />
			</Theme>
		{/each}
	</div>

	{#if palette.checks.length}
		<p class="text-sm text-muted-foreground">
			{passed} of {palette.checks.length} text pairs reach AA contrast (4.5 to 1){#if lowest !== undefined}; the lowest is {lowest.toFixed(2)} to 1{/if}.
		</p>
	{/if}
	{#if failed.length}
		<ul class="grid gap-1 text-sm">
			{#each failed as check (check.mode + check.text + check.on)}
				<li>
					<span class="font-mono text-xs">{check.text}</span> on <span class="font-mono text-xs">{check.on}</span>
					in {check.mode} is only {check.ratio.toFixed(2)} to 1.
				</li>
			{/each}
		</ul>
	{/if}
	{#if palette.adjusted.length}
		<div>
			<p class="eyebrow text-muted-foreground">Adjusted so text stays readable</p>
			<ul class="mt-1.5 grid gap-1.5 text-sm">
				{#each palette.adjusted as line (line)}
					<li class="border-s-2 border-primary ps-3">{line}</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
