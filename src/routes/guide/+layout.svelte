<script lang="ts">
	// Tailwind and the shadcn variables, as under /studio and /kit.
	import '../../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
