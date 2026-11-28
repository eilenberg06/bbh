<script lang="ts">
	import { cn } from '#lib/utils.ts';

	/**
	 * The brand's sign at the top of its kit: the chosen logo, or, while there is none, the name set
	 * in the brand's heading face. Always a link home. The logo comes in as an address (a `data:`
	 * SVG or an export) and is only ever shown through `<img>`.
	 */
	let {
		name,
		logo,
		href,
		class: className
	}: {
		name: string;
		/** The logo for the mode that is open, or nothing. */
		logo: string | null;
		href: string;
		class?: string;
	} = $props();

	// A logo that will not load (an export that went away) falls back to the name.
	let failed = $state<string | null>(null);
	const shown = $derived(logo && failed !== logo ? logo : null);
</script>

<a {href} class={cn('flex min-w-0 items-center gap-3 rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none', className)}>
	{#if shown}
		<!-- The name stays beside it: a logo may be a mark alone, and the kit is read by people who do not know it yet. -->
		<img src={shown} alt="" class="h-8 w-auto max-w-[6rem] shrink-0 object-contain object-left" onerror={() => (failed = shown)} />
	{/if}
	<span class="heading truncate text-lg/tight">{name}</span>
</a>
