<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { loadedWordmark } from './wordmark.ts';

	/**
	 * The brand's sign at the top of its kit: the chosen logo, or, while there is none, the name set
	 * in the brand's heading face. Always a link home. The logo comes in as an address (the
	 * `logo.svg` export or a version from the logo pack) and is only ever shown through `<img>`. The name stays beside a logo that
	 * is a mark alone, since the kit is read by people who do not know it yet; a wordmark already
	 * says it, so there it is left out (`wordmark.ts`).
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
	// Which logo was measured as a wordmark; until it has loaded, the name stays.
	let wordmark = $state<string | null>(null);
	const named = $derived(!shown || wordmark !== shown);
</script>

<a {href} class={cn('flex min-w-0 items-center gap-3 rounded-md focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none', className)}>
	{#if shown}
		<img
			src={shown}
			alt={named ? '' : name}
			class={cn('h-8 w-auto shrink-0 object-contain object-left', named ? 'max-w-[6rem]' : 'max-w-[12rem]')}
			onload={(event) => (wordmark = loadedWordmark(event) ? shown : null)}
			onerror={() => (failed = shown)}
		/>
	{/if}
	{#if named}<span class="heading truncate text-lg/tight">{name}</span>{/if}
</a>
