<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import type { BlockLogo } from './content.ts';

	/**
	 * The brand's sign inside a block: its real logo with the name beside it, or, while there is no
	 * logo, the name alone in the heading face. Never a stand-in mark. The logo is an address and is
	 * only shown through `<img>`; where a version for dark grounds exists, the dark scope shows that
	 * one, so the sign reads in both columns of the light-and-dark view.
	 */
	let {
		name,
		logo,
		showName = true,
		size = 'md',
		class: className
	}: {
		name: string;
		logo: BlockLogo | null;
		/** The name beside the logo, for a logo that is a mark alone. A wordmark is never doubled by it (see `wide`). */
		showName?: boolean;
		size?: 'sm' | 'md' | 'lg';
		class?: string;
	} = $props();

	const HEIGHT = { sm: 'h-6', md: 'h-8', lg: 'h-11' } as const;
	const TEXT = { sm: 'text-base/tight', md: 'text-lg/tight', lg: 'text-2xl/tight' } as const;

	// A logo that will not load falls back to the name.
	let failed = $state(false);
	const shown = $derived(failed ? null : logo);

	/*
	 * A logo much wider than tall is a wordmark: it already says the name, so the name is not set
	 * again beside it. Measured once the picture has loaded; until then the name stays.
	 */
	let wide = $state(false);
	const measure = (event: Event) => {
		const img = event.currentTarget as HTMLImageElement;
		wide = img.naturalHeight > 0 && img.naturalWidth / img.naturalHeight >= 2.5;
	};
	const named = $derived(showName && !(shown && wide));
</script>

<span class={cn('inline-flex min-w-0 items-center gap-2.5', className)}>
	{#if shown}
		<img src={shown.light} alt={named ? '' : name} class={cn(HEIGHT[size], 'w-auto max-w-[10rem] shrink-0 object-contain object-left', shown.dark && 'dark:hidden')} onload={measure} onerror={() => (failed = true)} />
		{#if shown.dark}
			<img src={shown.dark} alt={named ? '' : name} class={cn(HEIGHT[size], 'hidden w-auto max-w-[10rem] shrink-0 object-contain object-left dark:block')} />
		{/if}
	{/if}
	{#if named || !shown}
		<span class={cn('heading truncate', TEXT[size])}>{name}</span>
	{/if}
</span>
