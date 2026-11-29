<script lang="ts">
	// The picture of an avatar. It is only shown once it has loaded; until then the fallback is.
	import { Avatar as AvatarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: AvatarPrimitive.ImageProps = $props();
</script>

<AvatarPrimitive.Image bind:ref data-slot="avatar-image" class={cn('aspect-square size-full object-cover', className)} {...restProps} />
