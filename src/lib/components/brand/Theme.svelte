<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { styleOf, themeVars, type Look } from '#lib/theme.ts';
	import { cn } from '#lib/utils.ts';
	import { headingWeight, type Mode } from './kit.ts';

	/**
	 * A look, scoped to this element and what is inside it. The variables go into the inline style,
	 * so several looks can sit side by side on one page.
	 */
	let {
		look,
		mode,
		class: className,
		children,
		...rest
	}: HTMLAttributes<HTMLDivElement> & { look: Look; mode: Mode; children?: Snippet } = $props();

	const style = $derived.by(() => {
		const vars = themeVars(look, mode);
		// Tailwind writes shadows into a comma-separated list with its rings, where `none` is not
		// allowed and would take the focus ring down with it. A shadow of no size says the same.
		for (const name of ['--shadow-sm', '--shadow-md', '--shadow-lg']) if (vars[name] === 'none') vars[name] = '0 0 #0000';
		// Not every heading face has a semibold (Anton and Instrument Serif come in one weight).
		vars['--heading-weight'] = String(headingWeight(look.fonts.heading));
		return styleOf(vars);
	});
</script>

<div class={cn('theme', mode, className)} {style} {...rest}>
	{@render children?.()}
</div>
