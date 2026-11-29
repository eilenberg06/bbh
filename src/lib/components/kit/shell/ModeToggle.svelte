<script lang="ts">
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import { page } from '$app/state';
	import type { Mode } from '#lib/components/brand/kit.ts';
	import { cn } from '#lib/utils.ts';
	import { modeHref } from './nav.ts';

	/**
	 * Light or dark for the whole kit. The mode lives in the address, so these are plain links to
	 * the same page in the other mode: everything else in the address stays (the page's own
	 * settings, the section it was scrolled to), and they work before any script has loaded.
	 */
	let {
		mode,
		own = 'light',
		compact = false,
		class: className
	}: { mode: Mode; /** The brand's own mode, the one the address leaves out. */ own?: Mode; compact?: boolean; class?: string } = $props();

	const MODES = [
		{ id: 'light', name: 'Light', icon: Sun },
		{ id: 'dark', name: 'Dark', icon: Moon }
	] as const;
</script>

<nav class={cn('no-print inline-flex shrink-0 rounded-md border border-border p-0.5', className)} aria-label="Colour mode">
	{#each MODES as { id, name, icon: Icon } (id)}
		<a
			href={modeHref(page.url, id, own)}
			data-sveltekit-reset="false"
			data-sveltekit-replacestate
			aria-current={mode === id ? 'true' : undefined}
			title={compact ? name : undefined}
			class={[
				'inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-sm px-2 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
				mode === id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
			]}
		>
			<Icon class="size-3.5" aria-hidden="true" />
			<span class={compact ? 'sr-only' : ''}>{name}</span>
		</a>
	{/each}
</nav>
