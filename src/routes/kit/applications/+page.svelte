<script lang="ts">
	import type { PageProps } from './$types';

	/** Placeholder. The work package of this page replaces it. `data` is what the kit's layout loads. */
	let { data }: PageProps = $props();
</script>

<h1 class="heading text-3xl">applications</h1>
<p class="mt-2 text-muted-foreground">This page of the {data.draft?.name} kit is not built yet.</p>
