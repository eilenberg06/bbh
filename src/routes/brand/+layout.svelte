<script lang="ts">
	// The Tailwind stylesheet is loaded here and only here: the voice page at / stays unstyled.
	import '../../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
