<script lang="ts">
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { cn } from '#lib/utils.ts';
	import { monogram } from './frame.ts';

	/**
	 * The brand's mark in the frame: the chosen logo (through `<img>`, it is a drawing from outside),
	 * else the first letter of the name on the brand colour, else, before anything is started, a
	 * quiet sign that something is about to be made.
	 */
	let { logo, name, class: className }: { logo: string | null; name: string | undefined; class?: string } = $props();
	const letter = $derived(monogram(name));
</script>

{#if logo}
	<span class={cn('inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-card p-0.5', className)}>
		<img src={logo} alt="" class="size-full object-contain" />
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
