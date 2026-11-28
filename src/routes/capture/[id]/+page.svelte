<script lang="ts">
	import RunView from '#lib/components/capture/RunView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.brand?.meta.name ?? 'Capturing'} · Brand capture</title></svelte:head>

{#key data.id}
	<RunView id={data.id} url={data.url} guidelineUrl={data.guidelineUrl} initialBrand={data.brand} />
{/key}
