<script lang="ts">
	/* A line between groups of choices, in the brand's border width. */
	import type { Separator as SeparatorPrimitive } from 'bits-ui';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: SeparatorPrimitive.RootProps = $props();
</script>

<Separator bind:ref data-slot="select-separator" class={cn('pointer-events-none -mx-1 my-1 w-auto', className)} {...restProps} />
