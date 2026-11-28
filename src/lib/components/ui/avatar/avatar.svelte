<script lang="ts">
	/*
	 * shadcn's avatar on bits-ui: a picture in a circle, and the initials in its place until the
	 * picture has loaded or when it cannot. Round whatever the brand's roundness, as in shadcn: a
	 * face or a mark in a square reads as a thumbnail, not as someone.
	 */
	import { Avatar as AvatarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		loadingStatus = $bindable('loading'),
		class: className,
		...restProps
	}: AvatarPrimitive.RootProps = $props();
</script>

<AvatarPrimitive.Root
	bind:ref
	bind:loadingStatus
	data-slot="avatar"
	class={cn('relative flex size-8 shrink-0 overflow-hidden rounded-full', className)}
	{...restProps}
/>
