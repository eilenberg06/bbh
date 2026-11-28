<script lang="ts">
	import type { Studio } from '#lib/studio/client.svelte.ts';

	/** Placeholder. Its work package replaces the body and keeps the props. */
	let { studio }: { studio: Studio } = $props();
</script>

<div class="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
	StrategyPanel is not built yet. {studio.state.guide}
</div>
