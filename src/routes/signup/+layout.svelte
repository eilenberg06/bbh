<script lang="ts">
	// Tailwind and the shadcn variables, as on /start: the account pages wear the neutral look.
	import '../../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
