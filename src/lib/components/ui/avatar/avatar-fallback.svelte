<script lang="ts">
	// What an avatar shows without a picture: usually the initials (`initialsOf`), on the muted colour.
	import { Avatar as AvatarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let { ref = $bindable(null), class: className, ...restProps }: AvatarPrimitive.FallbackProps = $props();
</script>

<AvatarPrimitive.Fallback
	bind:ref
	data-slot="avatar-fallback"
	class={cn('flex size-full items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground select-none', className)}
	{...restProps}
/>
