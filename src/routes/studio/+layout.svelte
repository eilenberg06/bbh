<script lang="ts">
	// Tailwind and the shadcn variables, as under /brand and /kit. The voice page at / stays unstyled.
	import '../../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
