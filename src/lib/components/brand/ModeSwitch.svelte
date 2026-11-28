<script lang="ts">
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import type { Mode } from './kit.ts';

	/**
	 * Light or dark for the whole page. The mode lives in the address (`?mode=dark`), so these are
	 * plain links: they work before the page's script has loaded, and a reload keeps the mode.
	 */
	let { mode }: { mode: Mode } = $props();

	const MODES = [
		{ id: 'light', name: 'Light', icon: Sun },
		{ id: 'dark', name: 'Dark', icon: Moon }
	] as const;
</script>

<nav class="inline-flex shrink-0 rounded-md border border-border p-0.5" aria-label="Colour mode">
	{#each MODES as { id, name, icon: Icon } (id)}
		<a
			href="?mode={id}"
			data-sveltekit-reset="false"
			data-sveltekit-replacestate
			aria-current={mode === id ? 'true' : undefined}
			class={[
				'inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2 text-xs font-medium transition-colors',
				mode === id ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'
			]}
		>
			<Icon class="size-3.5" aria-hidden="true" />
			<span class="max-sm:sr-only">{name}</span>
		</a>
	{/each}
</nav>
