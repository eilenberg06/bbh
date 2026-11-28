<script lang="ts">
	import type { OptionStep } from '#lib/brand.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';

	/** Placeholder. Its work package replaces the body and keeps the props. */
	let { studio, step }: { studio: Studio; step: OptionStep } = $props();
</script>

<div class="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
	The panel for {step} is not built yet. {studio.state.guide}
</div>
