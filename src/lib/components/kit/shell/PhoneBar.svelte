<script lang="ts">
	import Menu from '@lucide/svelte/icons/menu';
	import X from '@lucide/svelte/icons/x';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import type { Mode } from '#lib/components/brand/kit.ts';
	import BrandMark from './BrandMark.svelte';
	import ModeToggle from './ModeToggle.svelte';
	import NavList from './NavList.svelte';

	/**
	 * The kit's top bar below the wide layout: the brand's sign, light and dark, and a button that
	 * opens the navigation as a sheet from the side. The bar stays at the top while the page
	 * scrolls; it is exactly 3.5rem high, which the layout passes on to the pages as
	 * `--kit-sticky-top` so their own sticky parts sit below it.
	 *
	 * The sheet is a native modal `<dialog>`: it keeps the focus inside, closes with Escape, and
	 * gives the focus back to the button. It stays in place in the page, so it wears the brand's
	 * look like everything around it.
	 */
	let { name, logo, home, mode, own = 'light' }: { name: string; logo: string | null; home: string; mode: Mode; own?: Mode } = $props();

	let sheet = $state<HTMLDialogElement>();
	let open = $state(false);

	const show = () => {
		sheet?.showModal();
		open = true;
	};
	const hide = () => sheet?.close();

	// A link in the sheet leads to another page: the sheet has done its work. Closing it hands the
	// focus back to the menu button; on a new page it belongs at the start instead, as after any
	// other link, so the keyboard and a screen reader begin with the page and not the bar.
	afterNavigate(() => {
		if (!sheet?.open) return;
		hide();
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
	});

	// Turning a tablet to landscape brings the sidebar back; a sheet left open would cover it.
	onMount(() => {
		const wide = matchMedia('(min-width: 64rem)');
		const onChange = () => wide.matches && hide();
		wide.addEventListener('change', onChange);
		return () => wide.removeEventListener('change', onChange);
	});

	/** A click on the dimmed backdrop lands on the dialog itself, outside its panel. */
	function onclick(event: MouseEvent) {
		if (event.target === sheet) hide();
	}
</script>

<header class="no-print sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md lg:hidden">
	<div class="flex h-14 items-center gap-3 px-4">
		<BrandMark {name} {logo} href={home} class="me-auto" />
		<ModeToggle {mode} {own} compact />
		<button
			type="button"
			class="inline-flex size-9 items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
			aria-label="Open the navigation"
			aria-haspopup="dialog"
			aria-expanded={open}
			onclick={show}
		>
			<Menu class="size-5" aria-hidden="true" />
		</button>
	</div>
</header>

<dialog
	bind:this={sheet}
	aria-label="Navigation"
	class="sheet no-print fixed inset-y-0 start-0 m-0 h-dvh max-h-none w-[min(20rem,calc(100vw-3rem))] max-w-none overflow-y-auto border-e border-border bg-background p-0 text-foreground shadow-lg backdrop:bg-foreground/30 lg:hidden"
	{onclick}
	onclose={() => (open = false)}
>
	<div class="flex h-14 items-center gap-3 border-b border-border px-4">
		<BrandMark {name} {logo} href={home} class="me-auto" />
		<button
			type="button"
			class="inline-flex size-9 items-center justify-center rounded-md transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
			aria-label="Close the navigation"
			onclick={hide}
		>
			<X class="size-5" aria-hidden="true" />
		</button>
	</div>
	<nav class="px-2 py-5" aria-label="Brand kit">
		<NavList {mode} {own} />
	</nav>
	<div class="border-t border-border px-4 py-4">
		<ModeToggle {mode} {own} class="w-full" />
	</div>
</dialog>

<style>
	/* The sheet slides in from the side at the brand's speed, unless the reader asked for less motion. */
	.sheet[open] {
		animation: sheet-in var(--duration) var(--easing);
	}
	.sheet[open]::backdrop {
		animation: backdrop-in var(--duration) var(--easing);
	}
	@keyframes sheet-in {
		from {
			translate: -100% 0;
		}
	}
	@keyframes backdrop-in {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sheet[open],
		.sheet[open]::backdrop {
			animation: none;
		}
	}
</style>
