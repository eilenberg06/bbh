<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.ts';

	/**
	 * A row of radio tiles where one is picked: the arrow keys, Home and End move the pick and the
	 * keyboard together (only the picked tile, else the first, is a stop for Tab). The tiles are the
	 * children; each must be a `role="radio"` element, as `ChoiceTile` with `kind="radio"` is.
	 */
	let {
		label,
		count,
		onselect,
		class: className,
		children,
		...rest
	}: {
		label: string;
		count: number;
		onselect: (index: number) => void;
		class?: string;
		children: Snippet;
		[key: `data-${string}`]: unknown;
	} = $props();

	let root = $state<HTMLElement>();

	function keys(event: KeyboardEvent) {
		const radios = [...(root?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])].filter((radio) => radio.offsetParent !== null);
		const index = radios.indexOf(event.target as HTMLElement);
		if (index < 0 || !count) return;
		let next: number;
		if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = index + 1;
		else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = index - 1;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = radios.length - 1;
		else return;
		event.preventDefault();
		const target = radios[(next + radios.length) % radios.length];
		const at = Number(target.dataset.index ?? next);
		onselect(at);
		target.focus();
	}
</script>

<div bind:this={root} role="radiogroup" aria-label={label} tabindex="-1" class={cn('outline-none', className)} onkeydown={keys} {...rest}>
	{@render children()}
</div>
