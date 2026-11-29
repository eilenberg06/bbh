<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { onMount } from 'svelte';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { tooLight, typedHex } from './describe.ts';
	import { colorHints, type ColorHints } from './suggest.ts';

	/**
	 * Where the colour step starts: the person picks the brand colour. Offered first are the
	 * colours of the brand's own material and the colour decided so far; any other can be picked
	 * from the system's colour picker or typed as hex. The competitors' colours from the strategy
	 * are shown beside it, since the three palettes are placed against them.
	 */
	let { value = $bindable() }: { value: string | undefined } = $props();

	let hints = $state<ColorHints>({ anchors: [], competitors: [] });
	let loaded = $state(false);
	let typed = $state('');
	const uid = $props.id();

	onMount(async () => {
		hints = await colorHints();
		loaded = true;
		value ??= hints.anchors[0]?.hex ?? hints.current;
		typed = value ?? '';
	});

	const offered = $derived([
		...(hints.current && !hints.anchors.some((hint) => hint.hex === hints.current) ? [{ hex: hints.current, where: 'the colour decided so far' }] : []),
		...hints.anchors
	]);
	const invalid = $derived(typed.trim() !== '' && !typedHex(typed));

	function take(hex: string) {
		value = hex;
		typed = hex;
	}
</script>

<div class="grid gap-4">
	{#if offered.length}
		<fieldset class="grid gap-2">
			<legend class="eyebrow mb-2 text-muted-foreground">From your material</legend>
			<div class="flex flex-wrap gap-2">
				{#each offered as hint (hint.hex)}
					<button
						type="button"
						class={[
							'flex items-center gap-2 rounded-lg border-(length:--border-width) py-1.5 ps-1.5 pe-3 text-start text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
							value === hint.hex ? 'border-foreground bg-accent text-accent-foreground' : 'border-border hover:bg-accent'
						]}
						aria-pressed={value === hint.hex}
						title={hint.where}
						onclick={() => take(hint.hex)}
					>
						<span class="size-7 shrink-0 rounded-md border border-border" style:background-color={hint.hex}></span>
						<span class="grid leading-tight">
							<span class="flex items-center gap-1 font-mono text-xs">
								{hint.hex}{#if value === hint.hex}<Check class="size-3" aria-hidden="true" />{/if}
							</span>
							<span class="max-w-48 truncate text-xs text-muted-foreground">{hint.where}</span>
						</span>
					</button>
				{/each}
			</div>
		</fieldset>
	{:else if loaded}
		<p class="text-sm text-muted-foreground">
			Nothing in the material names a brand colour. Pick the one the brand should be known by.
		</p>
	{/if}

	<div class="flex flex-wrap items-end gap-3">
		<div class="grid gap-1.5">
			<Label for="{uid}-pick">Brand colour</Label>
			<input
				id="{uid}-pick"
				type="color"
				class="h-9 w-14 cursor-pointer rounded-md border-(length:--border-width) border-input bg-background p-1"
				value={value ?? '#777777'}
				oninput={(event) => take(event.currentTarget.value.toUpperCase())}
			/>
		</div>
		<div class="grid min-w-0 flex-1 gap-1.5 sm:max-w-44">
			<Label for="{uid}-hex">Or type it</Label>
			<Input
				id="{uid}-hex"
				class="font-mono"
				placeholder="#B4472B"
				bind:value={typed}
				aria-invalid={invalid}
				aria-describedby="{uid}-hex-note"
				oninput={() => {
					// An emptied or half-typed field names no colour: the hosts' buttons then wait, and never send the last valid one.
					value = typedHex(typed);
				}}
			/>
		</div>
		<p id="{uid}-hex-note" class={['basis-full text-xs', invalid ? 'text-destructive' : 'text-muted-foreground']}>
			{#if invalid}
				A hex value has six digits, like #B4472B.
			{:else if value && tooLight(value)}
				{value} is a light colour: its buttons get dark text, and links, focus rings and charts in it barely show on a light page. A deeper shade of it carries the brand more safely.
			{:else}
				A clear, medium to dark colour comes through unchanged most often.
			{/if}
		</p>
	</div>

	{#if hints.competitors.length}
		<div class="grid gap-2">
			<p class="eyebrow text-muted-foreground">Your competitors</p>
			<ul class="flex flex-wrap gap-x-4 gap-y-2 text-sm">
				{#each hints.competitors as competitor (competitor.name)}
					<li class="flex items-center gap-1.5">
						<span class="flex -space-x-1" aria-hidden="true">
							{#each competitor.colors as color (color)}
								<span class="size-4 rounded-full border border-border" style:background-color={color}></span>
							{/each}
						</span>
						{competitor.name}
						<span class="sr-only">: {competitor.colors.join(', ')}</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
