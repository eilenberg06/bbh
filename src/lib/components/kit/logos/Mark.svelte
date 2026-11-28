<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { crop, type Measure } from './geometry.ts';

	/**
	 * The logo as a CSS background, cropped to its drawn part, so its edges are the drawing's edges.
	 * The logo comes from the `--logo` variable an ancestor sets (`url("data:...")`): the drawing is
	 * in the page once and every repeat is as inert as an image. Set the width; the height follows.
	 * `recolour` paints the drawing's shape in a colour role instead (for showing what not to do).
	 */
	let {
		measure,
		label,
		recolour = false,
		class: className,
		style
	}: { measure: Measure | null; label?: string; recolour?: boolean; class?: string; style?: string } = $props();

	const fit = $derived(measure ? crop(measure) : { ratio: '1 / 1', size: 'contain', position: 'center' });
</script>

<span
	class={cn('block [print-color-adjust:exact]', recolour && 'bg-chart-3', className)}
	style:aspect-ratio={fit.ratio}
	style:background-image={recolour ? undefined : 'var(--logo)'}
	style:background-size={fit.size}
	style:background-position={fit.position}
	style:background-repeat="no-repeat"
	style:mask-image={recolour ? 'var(--logo)' : undefined}
	style:mask-size={recolour ? fit.size : undefined}
	style:mask-position={recolour ? fit.position : undefined}
	style:mask-repeat={recolour ? 'no-repeat' : undefined}
	{style}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
></span>
