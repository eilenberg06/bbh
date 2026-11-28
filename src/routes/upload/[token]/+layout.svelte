<script lang="ts">
	// Tailwind and the shadcn variables, as under /brand, /kit and /studio. The voice page at / stays unstyled.
	import '../../../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
