<script lang="ts">
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { loadedWordmark } from '#lib/components/kit/shell/wordmark.ts';
	import { cn } from '#lib/utils.ts';
	import { monogram } from './frame.ts';

	/**
	 * The brand's mark in the frame: the chosen logo (through `<img>`, it is a drawing from outside),
	 * else the first letter of the name on the brand colour, else, before anything is started, a
	 * quiet sign that something is about to be made. A logo that is a wordmark (`wordmark.ts`) is
	 * shown at its own width, without the square, and `wordmark` tells the frame to leave the name
	 * beside it out, since the logo already says it. A wordmark's lettering is usually dark, so in
	 * dark mode the version of the logo pack made for dark grounds is shown where there is one.
	 */
	let {
		logo,
		name,
		onDark,
		wordmark = $bindable(false),
		class: className
	}: {
		logo: string | null;
		name: string | undefined;
		/** The address of the logo for dark grounds (an export that may not exist). */
		onDark?: string;
		wordmark?: boolean;
		class?: string;
	} = $props();
	let darkFailed = $state<string | null>(null);
	const dark = $derived(onDark && darkFailed !== onDark ? onDark : null);
	const letter = $derived(monogram(name));
	// Which logo was measured; a new logo is not taken for a wordmark until it has loaded.
	let measured = $state<string | null>(null);
	$effect(() => {
		wordmark = Boolean(logo) && measured === logo;
	});
</script>

{#if logo && wordmark}
	<img src={logo} alt={name ?? ''} class={cn('h-8 w-auto max-w-[9rem] shrink-0 object-contain object-left', dark && 'dark:hidden', className)} />
	{#if dark}
		<img
			src={dark}
			alt={name ?? ''}
			class={cn('hidden h-8 w-auto max-w-[9rem] shrink-0 object-contain object-left dark:block', className)}
			onerror={() => (darkFailed = dark)}
		/>
	{/if}
{:else if logo}
	<!-- The logo at the full height of the bar, not shrunk into a framed square. -->
	<span class={cn('inline-flex size-8 shrink-0 items-center justify-center overflow-hidden', className)}>
		<img src={logo} alt="" class="size-full object-contain" onload={(event) => (measured = loadedWordmark(event) ? logo : null)} />
	</span>
{:else if letter}
	<span
		class={cn(
			'heading inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground shadow-sm transition-colors',
			className
		)}
		aria-hidden="true">{letter}</span
	>
{:else}
	<span
		class={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground', className)}
		aria-hidden="true"
	>
		<Sparkles class="size-4" />
	</span>
{/if}
