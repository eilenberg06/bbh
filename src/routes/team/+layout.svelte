<script lang="ts">
	// Tailwind and the shadcn variables: this page wears the neutral look of the account pages.
	import '../../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
