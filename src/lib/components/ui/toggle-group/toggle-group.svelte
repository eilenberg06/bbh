<script lang="ts" module>
	/*
	 * shadcn's toggle group on bits-ui: one choice or several among toggles, moved through with the
	 * arrow keys. The group hands its variant, size and spacing to its items through a context.
	 */
	import { getContext, setContext } from 'svelte';
	import type { ToggleVariants } from '#lib/components/ui/toggle/index.ts';

	type ToggleGroupContext = ToggleVariants & { spacing?: number };

	const KEY = Symbol('toggle-group');

	export function setToggleGroupCtx(props: ToggleGroupContext) {
		setContext(KEY, props);
	}

	export function getToggleGroupCtx() {
		return getContext<ToggleGroupContext | undefined>(KEY) ?? {};
	}
</script>

<script lang="ts">
	import { ToggleGroup as ToggleGroupPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		size = 'default',
		spacing = 0,
		variant = 'default',
		...restProps
	}: ToggleGroupPrimitive.RootProps & ToggleVariants & { spacing?: number } = $props();

	// A getter object, so items follow when the group's props change.
	setToggleGroupCtx({
		get variant() {
			return variant;
		},
		get size() {
			return size;
		},
		get spacing() {
			return spacing;
		}
	});
</script>

<!--
	Discriminated unions and destructuring (needed for a bindable) do not get along, so `value` is
	cast to `never`, as in shadcn's own.
-->
<ToggleGroupPrimitive.Root
	bind:value={value as never}
	bind:ref
	data-slot="toggle-group"
	data-variant={variant}
	data-size={size}
	data-spacing={spacing}
	style="--gap: {spacing}"
	class={cn(
		'group/toggle-group flex w-fit items-center gap-[--spacing(var(--gap))] rounded-md data-[spacing=0]:data-[variant=outline]:shadow-xs',
		className
	)}
	{...restProps}
/>
