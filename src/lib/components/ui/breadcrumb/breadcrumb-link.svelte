<script lang="ts" module>
	/** How a step that leads somewhere looks; exported for a `child` that is not a link. */
	export const breadcrumbLinkClass =
		'rounded-sm transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50';
</script>

<script lang="ts">
	/*
	 * A step that leads somewhere. `child` hands its attributes to an element of the caller's own
	 * (a button that opens a menu, a link of a router), as in shadcn.
	 */
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		href = undefined,
		child,
		children,
		...restProps
	}: WithElementRef<HTMLAnchorAttributes> & {
		child?: Snippet<[{ props: HTMLAnchorAttributes }]>;
	} = $props();

	const attrs = $derived({
		'data-slot': 'breadcrumb-link',
		class: cn(breadcrumbLinkClass, className),
		href,
		...restProps
	});
</script>

{#if child}
	{@render child({ props: attrs })}
{:else}
	<a bind:this={ref} {...attrs}>
		{@render children?.()}
	</a>
{/if}
