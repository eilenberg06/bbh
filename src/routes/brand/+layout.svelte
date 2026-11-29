<script lang="ts">
	// The Tailwind stylesheet is loaded here and only here: the voice page at / stays unstyled.
	import '../../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<!-- The fonts' files come from here; opening the connection early saves a round trip. -->
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
</svelte:head>

{@render children()}
