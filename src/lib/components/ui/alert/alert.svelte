<script lang="ts" module>
	import { type VariantProps, tv } from 'tailwind-variants';

	/**
	 * shadcn's alert: a message in the page (not over it) with an optional icon, a title and a
	 * description. The destructive one says it in words too, never in red alone.
	 */
	export const alertVariants = tv({
		base: 'relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border-(length:--border-width) px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current',
		variants: {
			variant: {
				default: 'bg-card text-card-foreground',
				destructive:
					'border-destructive/50 bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 [&>svg]:text-current dark:border-destructive/60'
			}
		},
		defaultVariants: {
			variant: 'default'
		}
	});

	export type AlertVariant = VariantProps<typeof alertVariants>['variant'];
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> & {
		variant?: AlertVariant;
	} = $props();
</script>

<!--
	`role="alert"` as in shadcn. An alert that is in the page from the start is read with the page;
	one that appears later is announced at once, so put a quieter `role="status"` on what is only news.
-->
<div bind:this={ref} data-slot="alert" class={cn(alertVariants({ variant }), className)} role="alert" {...restProps}>
	{@render children?.()}
</div>
