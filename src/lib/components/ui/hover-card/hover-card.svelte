<script lang="ts">
	import { LinkPreview as HoverCardPrimitive } from 'bits-ui';

	/**
	 * A hover card: a preview of what a link leads to, shown while the pointer rests on it or the
	 * link has keyboard focus. Only for a look ahead: the link itself must say enough without it.
	 */
	let { open = $bindable(false), openDelay = 500, closeDelay = 200, ...restProps }: HoverCardPrimitive.RootProps = $props();
</script>

<HoverCardPrimitive.Root bind:open {openDelay} {closeDelay} {...restProps} />
