<script lang="ts">
	import type { Mode } from '#lib/components/brand/kit.ts';
	import BrandMark from './BrandMark.svelte';
	import ModeToggle from './ModeToggle.svelte';
	import NavList from './NavList.svelte';

	/**
	 * The kit's navigation on wide screens: the brand's sign at the top, the pages grouped below,
	 * light and dark at the foot. It stays in view while the page scrolls, and scrolls on its own
	 * if the window is short.
	 */
	let { name, logo, home, mode, own = 'light' }: { name: string; logo: string | null; home: string; mode: Mode; own?: Mode } = $props();
</script>

<aside class="no-print sticky top-0 hidden h-dvh flex-col border-e border-border lg:flex">
	<div class="flex h-16 shrink-0 items-center px-5">
		<BrandMark {name} {logo} href={home} />
	</div>
	<nav class="min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-6" aria-label="Brand kit">
		<NavList {mode} {own} />
	</nav>
	<div class="shrink-0 border-t border-border px-5 py-4">
		<ModeToggle {mode} {own} class="w-full" />
	</div>
</aside>
