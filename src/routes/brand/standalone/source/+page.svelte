<script lang="ts">
	import BrandPage from '#lib/components/brand/BrandPage.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<BrandPage {...data} standalone />
