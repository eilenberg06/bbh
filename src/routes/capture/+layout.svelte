<script lang="ts">
	// The capture pages carry their own quiet chrome; the brand they show is the only colour.
	import '#lib/components/capture/capture.css';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	// ?mode=dark turns the tool's chrome dark (the brand's own tiles keep their colours).
	const dark = $derived(page.url.searchParams.get('mode') === 'dark');
</script>

<svelte:head>
	<title>Brand capture</title>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" />
</svelte:head>

<div class:capture-dark={dark}>{@render children()}</div>
